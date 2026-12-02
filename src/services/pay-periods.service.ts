import { supabase } from '@/lib/supabase'
import { handleError, invalidatesOnWrite, sessionUser, type ServiceResult, SIGNED_OUT_MESSAGE } from './_base'
import type { PayPeriod } from '@/types/'

export const payPeriodsService = invalidatesOnWrite({
    async getActive(): Promise<ServiceResult<PayPeriod>> {
        try {
            const { data, error } = await supabase
                .from('pay_periods')
                .select('*')
                .eq('status', 'active')
                // No active period is a normal state (between pay periods), not an error.
                .maybeSingle()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async getAll(): Promise<ServiceResult<PayPeriod[]>> {
        try {
            const { data, error } = await supabase
                .from('pay_periods')
                .select('*')
                .order('start_date', { ascending: false })

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async openNew(input: {
        start_date: string
        /** 0 when the income varies or isn't known yet. */
        salary_amount: number
        notes?: string
    }): Promise<ServiceResult<PayPeriod>> {
        try {
            const user = await sessionUser()
            if (!user) throw new Error(SIGNED_OUT_MESSAGE)

            const { data, error } = await supabase
                .from('pay_periods')
                .insert({ ...input, user_id: user.id, status: 'active' })
                .select()
                .single()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    // Close the active period: its closing balance and end date are fixed from here on.
    // The database refuses an end date before the period's last transaction and takes the
    // closing balance from the accounts itself (pay_periods_guard); the one sent here only
    // covers a database without that rule.
    // Undo the last close: the newest closed period runs again, and the period opened after
    // it goes, as long as nothing was recorded in it. The database checks and refuses otherwise.
    async reopenLast(): Promise<ServiceResult<PayPeriod>> {
        try {
            const { data, error } = await supabase.rpc('reopen_last_period')
            if (error) throw error
            return { data: data as PayPeriod, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

    async close(id: string, closingBalance: number, endDate: string): Promise<ServiceResult<PayPeriod>> {
        try {
            const { data, error } = await supabase
                .from('pay_periods')
                .update({ status: 'closed', closing_balance: closingBalance, end_date: endDate })
                .eq('id', id)
                .select()
                .single()

            if (error) throw error
            return { data, error: null }
        } catch (err) {
            return { data: null, error: handleError(err) }
        }
    },

})