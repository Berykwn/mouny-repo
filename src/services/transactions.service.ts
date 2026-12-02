import { supabase } from '@/lib/supabase'
import { fetchAllPages, handleError, invalidatesOnWrite, sessionUser, isMissingColumn, isMissingFunction, NULL_ARG, type ServiceResult, SIGNED_OUT_MESSAGE } from './_base'
import type { Transaction, TransactionWithDetails, TransactionType } from '@/types/'
import { countUse, type CategoryUse } from '@/features/transactions/lib/category-order'
import { EMPTY_PERIOD_SUMMARY, summarizeTransactions, summaryFromTotals, type PeriodSummary } from '@/lib/period-summary'

export interface CreateTransactionInput {
    pay_period_id: string
    account_id: string
    category_id?: string
    type: TransactionType
    amount: number
    note?: string
    date: string
    wish_list_item_id?: string
    debt_id?: string
    recurring_bill_id?: string
    /** Spending only: the part someone else paid, which never touches an account. */
    covered_amount?: number
}

/**
 * Leave covered_amount out when it's 0, so recording keeps working on a database that
 * doesn't have the column yet (20261123000100_covered_amount).
 */
function withoutZeroCover<T extends { covered_amount?: number | null }>(input: T): T {
    if (input.covered_amount) return input
    const rest = { ...input }
    delete rest.covered_amount
    return rest
}

/** Just the table's own columns — a TransactionWithDetails also carries joined account/category. */
function toRow(tx: Transaction): Transaction {
    return withoutZeroCover({
        id: tx.id,
        user_id: tx.user_id,
        pay_period_id: tx.pay_period_id,
        account_id: tx.account_id,
        category_id: tx.category_id,
        type: tx.type,
        amount: tx.amount,
        note: tx.note,
        date: tx.date,
        created_at: tx.created_at,
        wish_list_item_id: tx.wish_list_item_id,
        transfer_id: tx.transfer_id,
        debt_id: tx.debt_id,
        recurring_bill_id: tx.recurring_bill_id,
        wish_quantity: tx.wish_quantity,
        // Set again by the database from the account and category; sent only to fill the type.
        account_is_savings: tx.account_is_savings,
        category_is_savings: tx.category_is_savings,
        covered_amount: tx.covered_amount,
    })
}

/**
 * Whether the account and category counted as savings when the transaction was made: a
 * closed period keeps the flags it closed with, so its numbers don't change when an
 * account is marked as savings later. Falls back to the current flags on a database that
 * doesn't have the columns yet.
 */
function withSavingsFlagsAtTheTime(tx: TransactionWithDetails): TransactionWithDetails {
    return {
        ...tx,
        account: { ...tx.account, is_savings: tx.account_is_savings ?? tx.account.is_savings },
        category: tx.category && { ...tx.category, is_savings: tx.category_is_savings ?? tx.category.is_savings },
    }
}

export const transactionsService = invalidatesOnWrite({
    async getByPeriod(periodId: string): Promise<ServiceResult<TransactionWithDetails[]>> {
        try {
            const withRole = () => fetchAllPages((from, to) => supabase
                .from('transactions')
                .select(`
          *,
          account:accounts(id, name, type, is_savings, role),
          category:categories(id, name, color, bg_color, icon, is_savings, kind)
        `)
                .eq('pay_period_id', periodId)
                .order('date', { ascending: false })
                .order('id')
                .range(from, to))
            // A database without 20261109000100_account_roles has no accounts.role: the
            // ledger still loads, and roleOf falls back on is_savings.
            const withoutRole = () => fetchAllPages((from, to) => supabase
                .from('transactions')
                .select(`
          *,
          account:accounts(id, name, type, is_savings),
          category:categories(id, name, color, bg_color, icon, is_savings, kind)
        `)
                .eq('pay_period_id', periodId)
                .order('date', { ascending: false })
                .order('id')
                .range(from, to))

            let data: TransactionWithDetails[]
            try {
                data = await withRole()
            } catch (err) {
                if (!isMissingColumn(err as { code?: string })) throw err
                data = await withoutRole()
            }

            return { data: data.map(withSavingsFlagsAtTheTime), error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async create(input: CreateTransactionInput): Promise<ServiceResult<Transaction>> {
        try {
            const user = await sessionUser()
            if (!user) throw new Error(SIGNED_OUT_MESSAGE)

            const { data, error } = await supabase
                .from('transactions')
                .insert(withoutZeroCover({ ...input, user_id: user.id }))
                .select()
                .single()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async update(id: string, input: Partial<CreateTransactionInput>): Promise<ServiceResult<Transaction>> {
        try {
            const { data, error } = await supabase
                .from('transactions')
                .update(input)
                .eq('id', id)
                .select()
                .single()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    /**
     * Edits that don't move money: category, note and date (cleared values saved as null),
     * and which bill it pays and how much someone else covered, when those are given.
     */
    async updateDetails(id: string, input: { category_id: string | null; note: string | null; date: string; recurring_bill_id?: string | null; covered_amount?: number }): Promise<ServiceResult<Transaction>> {
        try {
            // The caller leaves covered_amount out when it didn't change, so a database
            // without the column still takes the other edits.
            const { data, error } = await supabase
                .from('transactions')
                .update(input)
                .eq('id', id)
                .select()
                .single()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    /**
     * Change a transaction's amount, account, type or cover. The balance trigger moves the
     * difference, and refuses the change if it overdraws the account; a transfer, debt
     * or wish transaction's money can't be changed this way at all.
     */
    async replace(original: Transaction, input: CreateTransactionInput): Promise<ServiceResult<Transaction>> {
        try {
            const args = {
                p_id: original.id,
                p_pay_period_id: input.pay_period_id,
                p_account_id: input.account_id,
                p_category_id: input.category_id ?? NULL_ARG,
                p_type: input.type,
                p_amount: input.amount,
                p_note: input.note ?? NULL_ARG,
                p_date: input.date,
            }
            // The cover moves with the money in one update. A database without
            // 20261123000100_covered_amount has only the older function, with nothing to cover.
            let { data, error } = await supabase.rpc('replace_transaction', { ...args, p_covered_amount: input.covered_amount ?? 0 })
            if (isMissingFunction(error) && !input.covered_amount) {
                ({ data, error } = await supabase.rpc('replace_transaction', args))
            }
            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    /**
     * Turn a savings expense into the transfer it was: the money went into a savings
     * account rather than leaving. Same date, period and note; the source balance doesn't
     * move again, the savings account gains it, and the period still counts it as saved.
     */
    async moveToSavings(id: string, accountId: string): Promise<ServiceResult<Transaction>> {
        try {
            const { data, error } = await supabase.rpc('move_to_savings', { p_id: id, p_account_id: accountId })
            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    /** Put a deleted transaction back exactly as it was (the delete's undo). */
    async restore(original: Transaction): Promise<ServiceResult<null>> {
        try {
            const { error } = await supabase.from('transactions').insert(toRow(original))
            if (error) throw error
            return { data: null, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async remove(id: string): Promise<ServiceResult<null>> {
        try {
            const { error } = await supabase
                .from('transactions')
                .delete()
                .eq('id', id)

            if (error) throw error
            return { data: null, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async removeMany(ids: string[]): Promise<ServiceResult<null>> {
        try {
            const { error } = await supabase
                .from('transactions')
                .delete()
                .in('id', ids)

            if (error) throw error
            return { data: null, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async updateMany(ids: string[], input: Partial<CreateTransactionInput>): Promise<ServiceResult<Transaction[]>> {
        try {
            const { data, error } = await supabase
                .from('transactions')
                .update(input)
                .in('id', ids)
                .select()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async getPeriodSummaries(periodIds: string[]): Promise<ServiceResult<Record<string, PeriodSummary>>> {
        if (periodIds.length === 0) return { data: {}, error: null }

        try {
            // Summed in the database: one row per period however many transactions there are.
            const { data: totals, error: rpcError } = await supabase.rpc('period_summaries', { p_period_ids: periodIds })
            if (!isMissingFunction(rpcError)) {
                if (rpcError) throw rpcError
                const summaries: Record<string, PeriodSummary> = {}
                for (const id of periodIds) summaries[id] = EMPTY_PERIOD_SUMMARY
                for (const t of totals ?? []) {
                    summaries[t.pay_period_id] = summaryFromTotals(Number(t.income), Number(t.expense), Number(t.savings))
                }
                return { data: summaries, error: null }
            }

            // No RPC yet: every row, a page at a time, summed here.
            const data = await fetchAllPages((from, to) => supabase
                .from('transactions')
                .select('id, pay_period_id, type, amount, transfer_id, account:accounts(is_savings), category:categories(is_savings)')
                .in('pay_period_id', periodIds)
                .order('id')
                .range(from, to))

            const rowsByPeriod: Record<string, typeof data> = {}
            for (const id of periodIds) rowsByPeriod[id] = []
            for (const tx of data) if (tx.pay_period_id) rowsByPeriod[tx.pay_period_id]?.push(tx)

            const summaries: Record<string, PeriodSummary> = {}
            for (const id of periodIds) summaries[id] = summarizeTransactions(rowsByPeriod[id])

            return { data: summaries, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    /**
     * How many transactions each category had since `since` (inclusive), by category id:
     * what the add form orders its categories by. Only the ids are read, a page at a time.
     */
    async getCategoryUse(since: string): Promise<ServiceResult<CategoryUse>> {
        try {
            const rows = await fetchAllPages((from, to) => supabase
                .from('transactions')
                .select('category_id')
                .gte('date', since)
                .not('category_id', 'is', null)
                .order('id')
                .range(from, to))
            return { data: countUse(rows), error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },
})
