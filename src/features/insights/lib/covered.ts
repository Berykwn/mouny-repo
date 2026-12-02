import type { TransactionWithDetails } from '@/types'

export interface CoveredSummary {
    /** What others paid this period: never out of an account, so not in spending. */
    covered: number
    /** What you paid on those same entries yourself. */
    paidAlongside: number
    /** The entries someone covered, the biggest cover first. */
    entries: TransactionWithDetails[]
}

/**
 * Spending someone else paid for, in full (a gift) or in part. Kept apart from spending:
 * budgets and "kept" count only your own money, and this is what others added on top.
 */
export function coveredSummary(transactions: TransactionWithDetails[]): CoveredSummary {
    const entries = transactions
        .filter(t => t.type === 'expense' && (t.covered_amount ?? 0) > 0)
        .sort((a, b) => b.covered_amount - a.covered_amount)
    return {
        covered: entries.reduce((sum, t) => sum + t.covered_amount, 0),
        paidAlongside: entries.reduce((sum, t) => sum + t.amount, 0),
        entries,
    }
}
