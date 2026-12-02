import { describe, expect, it } from 'vitest'
import { tx } from '@/test/fixtures'
import type { PeriodStats } from '@/hooks/use-period-stats'
import type { BillDue } from '@/features/bills/lib/bills'
import type { RecurringBill } from '@/types'
import { shortDate } from '@/features/bills/lib/bill-labels'
import { daysWithoutEntries, heroNumbers, overdrawnBy, pickSmartLine, QUIET_DAYS, type SmartLineInput } from './home'
import { buildCashOutlook, outlookStartBalance, shortBeforePayday } from './cash-outlook'

function stats(overrides: Partial<PeriodStats> = {}): PeriodStats {
    return {
        totalIncome: 10_000_000,
        totalExpense: 2_000_000,
        totalSavings: 0,
        totalSpending: 2_000_000,
        oneOffSpending: 0,
        remaining: 8_000_000,
        reservedBills: 0,
        daysElapsed: 12,
        totalDays: 30,
        daysRemaining: 18,
        dailyAvg: 150_000,
        safeDaily: 421_052,
        projectedSpend: 4_700_000,
        projectedClose: 5_300_000,
        runwayDays: 53,
        noSpendDays: 0,
        isEndDateEstimated: false,
        isClosed: false,
        ...overrides,
    }
}

function bill(overrides: Partial<RecurringBill> = {}): RecurringBill {
    return {
        id: 'netflix',
        user_id: 'user-1',
        name: 'Netflix',
        amount: 54_000,
        kind: 'subscription',
        frequency: 'monthly',
        due_day: 23,
        due_month: null,
        starts_on: '2026-01-01',
        ends_on: null,
        paused: false,
        account_id: null,
        category_id: null,
        created_at: '2026-01-01T00:00:00Z',
        ...overrides,
    }
}

function due(b: RecurringBill, overrides: Partial<BillDue> = {}): BillDue {
    return { bill: b, dueDates: ['2026-10-23'], payments: [], paidAmount: 0, outstanding: 1, reserved: b.amount, nextDue: '2026-10-23', status: 'soon', ...overrides }
}

type AccountRow = SmartLineInput['accounts'][number]

function account(overrides: Partial<AccountRow> = {}): AccountRow {
    const role = overrides.role ?? 'everyday'
    return {
        id: 'bca',
        name: 'BCA',
        balance: 0,
        role,
        is_savings: role === 'savings',
        credit_limit: null,
        ...overrides,
    }
}

function input(overrides: Partial<SmartLineInput> = {}): SmartLineInput {
    return {
        today: '2026-10-19',
        bills: [],
        recentTransactions: [],
        debts: [],
        budgets: [],
        transactions: [],
        daysLeft: 6,
        accounts: [],
        dues: [],
        ...overrides,
    }
}

describe('heroNumbers', () => {
    it('is on track while the pace is within what is safe', () => {
        const hero = heroNumbers(stats())
        expect(hero.status).toBe('on-track')
        expect(hero.today).toBe(421_052)
        expect(hero.daysLeft).toBe(19)
        expect(hero.used).toBeCloseTo(0.2)
        expect(hero.elapsed).toBeCloseTo(0.4)
    })

    it('is tight once the pace runs faster than safe', () => {
        expect(heroNumbers(stats({ dailyAvg: 500_000 })).status).toBe('tight')
    })

    it('does not call a pace tight from the first days', () => {
        expect(heroNumbers(stats({ dailyAvg: 500_000, daysElapsed: 2 })).status).toBe('on-track')
    })

    it('is over once the money is gone', () => {
        expect(heroNumbers(stats({ remaining: -10_000 })).status).toBe('over')
    })

    it('stops giving a daily number once an estimated payday is reached', () => {
        expect(heroNumbers(stats({ isEndDateEstimated: true, daysRemaining: 0, daysElapsed: 30 })).pastPayday).toBe(true)
        expect(heroNumbers(stats({ isEndDateEstimated: false, daysRemaining: 0, daysElapsed: 30 })).pastPayday).toBe(false)
        expect(heroNumbers(stats({ isEndDateEstimated: true })).pastPayday).toBe(false)
    })

    it('never says on track while the cash-flow line dips below zero before payday', () => {
        expect(heroNumbers(stats(), { shortOn: '2026-11-12' }).status).toBe('short')
        // Even with a calm pace and late bills, running short is what Home leads with.
        expect(heroNumbers(stats(), { shortOn: '2026-11-12', overdueCount: 2 }).status).toBe('short')
        expect(heroNumbers(stats({ remaining: -1 }), { shortOn: '2026-11-12' }).status).toBe('over')
    })

    it('says bills are overdue rather than on track', () => {
        expect(heroNumbers(stats(), { overdueCount: 1 }).status).toBe('overdue')
        expect(heroNumbers(stats({ dailyAvg: 500_000 }), { overdueCount: 1 }).status).toBe('overdue')
    })

    it('says payday is due instead of forecasting to a payday that has come', () => {
        expect(heroNumbers(stats(), { shortOn: '2026-11-12', overdueCount: 2, paydayDue: true }).status).toBe('payday')
        expect(heroNumbers(stats({ dailyAvg: 500_000 }), { paydayDue: true }).status).toBe('payday')
        // Money already gone still leads.
        expect(heroNumbers(stats({ remaining: -1 }), { paydayDue: true }).status).toBe('over')
    })

    it('has no pace or today marker for a closed period', () => {
        const hero = heroNumbers(stats({ isClosed: true, safeDaily: null, daysRemaining: 0 }))
        expect(hero).toMatchObject({ status: 'closed', today: 8_000_000, elapsed: null, daysLeft: null, pastPayday: false })
    })
})

describe('pickSmartLine', () => {
    it('says nothing when nothing applies', () => {
        expect(pickSmartLine(input())).toBeNull()
    })

    it('flags a bill whose last two payments agree on a new amount', () => {
        const netflix = bill()
        const line = pickSmartLine(input({
            bills: [netflix],
            recentTransactions: [
                tx({ recurring_bill_id: 'netflix', amount: 65_000, date: '2026-08-23' }),
                tx({ recurring_bill_id: 'netflix', amount: 65_000, date: '2026-09-23' }),
            ],
        }))
        expect(line?.kind).toBe('bill-changed')
        expect(line?.parts.map(p => p.text).join('')).toContain('Netflix was paid')
        expect(line?.action.to).toBe('/bills')
    })

    it('waits for a second payment before calling one high month a change', () => {
        const line = pickSmartLine(input({
            bills: [bill()],
            recentTransactions: [
                tx({ recurring_bill_id: 'netflix', amount: 54_000, date: '2026-08-23' }),
                tx({ recurring_bill_id: 'netflix', amount: 65_000, date: '2026-09-23' }),
            ],
        }))
        expect(line).toBeNull()
    })

    it('lets a variable bill move under 10%', () => {
        const power = bill({ id: 'pln', name: 'Electricity', amount: 400_000 })
        const line = pickSmartLine(input({
            bills: [power],
            recentTransactions: [tx({ recurring_bill_id: 'pln', amount: 430_000, date: '2026-09-23' })],
        }))
        expect(line).toBeNull()
    })

    it('ignores a bill whose latest payment matches', () => {
        const line = pickSmartLine(input({
            bills: [bill()],
            recentTransactions: [
                tx({ recurring_bill_id: 'netflix', amount: 65_000, date: '2026-08-23' }),
                tx({ recurring_bill_id: 'netflix', amount: 54_000, date: '2026-09-23' }),
            ],
        }))
        expect(line).toBeNull()
    })

    it('puts a changed bill before an overdue receivable', () => {
        const line = pickSmartLine(input({
            bills: [bill()],
            recentTransactions: [tx({ recurring_bill_id: 'netflix', amount: 65_000, date: '2026-09-23' })],
            debts: [{ id: 'd', type: 'receivable', status: 'active', counterparty: 'Andi', remaining_amount: 500_000, due_date: '2026-10-10' }],
        }))
        expect(line?.kind).toBe('bill-changed')
    })

    it('flags an overdue receivable, not one still to come', () => {
        const later = { id: 'a', type: 'receivable', status: 'active', counterparty: 'Rina', remaining_amount: 100_000, due_date: '2026-11-01' }
        expect(pickSmartLine(input({ debts: [later] }))).toBeNull()
        const line = pickSmartLine(input({ debts: [later, { ...later, id: 'b', counterparty: 'Andi', due_date: '2026-10-10' }] }))
        expect(line?.kind).toBe('receivable-overdue')
        expect(line?.parts[0].text).toContain('Andi')
    })

    it('flags the budget most used up, from 80%', () => {
        const coffee = { id: 'coffee', name: 'Coffee' }
        const food = { id: 'food', name: 'Food' }
        const line = pickSmartLine(input({
            budgets: [{ category_id: 'coffee', amount: 300_000 }, { category_id: 'food', amount: 1_000_000 }],
            transactions: [tx({ amount: 260_000, category: coffee }), tx({ amount: 900_000, category: food })],
        }))
        expect(line?.kind).toBe('budget-low')
        expect(line?.parts.map(p => p.text).join('')).toMatch(/^Food has Rp\s100\.000 left of its Rp\s1\.000\.000 budget, with 6 days to go\.$/)
    })

    it('says by how much a budget is over', () => {
        const line = pickSmartLine(input({
            budgets: [{ category_id: 'coffee', amount: 300_000 }],
            transactions: [tx({ amount: 350_000, category: { id: 'coffee', name: 'Coffee' } })],
        }))
        expect(line?.parts.map(p => p.text).join('')).toMatch(/^Coffee is .*50\.000 over its/)
    })

    it('flags an account that cannot cover the bills due from it', () => {
        const internet = bill({ id: 'net', name: 'Internet', amount: 350_000, account_id: 'bca' })
        const line = pickSmartLine(input({
            accounts: [account({ balance: 120_000 })],
            dues: [due(internet)],
        }))
        expect(line?.kind).toBe('account-short')
        expect(line?.action.to).toBe('/accounts')
    })

    it('takes a card below zero as what is owed, not a problem', () => {
        const card = account({ id: 'cc', name: 'Visa', role: 'credit', balance: -2_000_000, credit_limit: 10_000_000 })
        expect(pickSmartLine(input({ accounts: [card] }))).toBeNull()
        expect(pickSmartLine(input({ accounts: [{ ...card, credit_limit: null, balance: -50_000_000 }] }))).toBeNull()
    })

    it('flags a card past its limit', () => {
        const line = pickSmartLine(input({
            accounts: [account({ id: 'cc', name: 'Visa', role: 'credit', balance: -10_300_000, credit_limit: 10_000_000 })],
        }))
        expect(line?.kind).toBe('account-short')
        expect(line?.parts.map(p => p.text).join('')).toMatch(/^Visa is Rp\s300\.000 over its limit\.$/)
    })

    it('checks a card’s bills against what is left of its limit', () => {
        const internet = bill({ id: 'net', name: 'Internet', amount: 350_000, account_id: 'cc' })
        const card = account({ id: 'cc', name: 'Visa', role: 'credit', balance: -800_000, credit_limit: 1_000_000 })
        const line = pickSmartLine(input({ accounts: [card], dues: [due(internet)] }))
        expect(line?.parts.map(p => p.text).join('')).toMatch(/^Visa has Rp\s200\.000 left of its limit, but/)
        expect(pickSmartLine(input({ accounts: [{ ...card, credit_limit: null }], dues: [due(internet)] }))).toBeNull()
    })

    it('keeps a budget line’s key while spending goes on, until it tips over', () => {
        const coffee = { id: 'coffee', name: 'Coffee' }
        const at = (amount: number) => pickSmartLine(input({
            budgets: [{ category_id: 'coffee', amount: 300_000 }],
            transactions: [tx({ amount, category: coffee })],
        }))?.key
        expect(at(250_000)).toBe(at(280_000))
        expect(at(320_000)).not.toBe(at(280_000))
    })

    it('keeps an account line’s key as its balance moves', () => {
        const at = (balance: number) => pickSmartLine(input({ accounts: [account({ balance })] }))?.key
        expect(at(-50_000)).toBe(at(-80_000))
    })

    it('leads with money running out before payday, the day the cash-flow chart names', () => {
        const internet = bill({ id: 'net', name: 'IndiHome', amount: 350_000 })
        const outlook = buildCashOutlook({
            today: '2026-11-09',
            days: 42,
            startBalance: 500_000,
            dailyPace: 124_000,
            bills: [],
            dues: [],
            window: { start: '2026-10-10', end: '2026-11-08' },
            expectedIncome: 9_500_000,
            debts: [],
        })
        const line = pickSmartLine(input({
            today: '2026-11-09',
            outlook,
            dues: [due(internet, { dueDates: ['2026-10-15'], nextDue: '2026-10-15', status: 'overdue' })],
            // A lower-priority line that would otherwise show.
            debts: [{ id: 'd', type: 'receivable', status: 'active', counterparty: 'Andi', remaining_amount: 500_000, due_date: '2026-10-10' }],
        }))
        const short = shortBeforePayday(outlook)!
        expect(line?.kind).toBe('cash-short')
        expect(line?.action.to).toBe('/insights?tab=cash-flow')
        expect(line?.parts.map(p => p.text).join('')).toBe(`Your everyday money dips below zero around ${shortDate(short.date)}, before payday. IndiHome is already overdue.`)
        // Home's status reads the same line.
        expect(heroNumbers(stats(), { shortOn: short.date }).status).toBe('short')
    })

    it('flags overdue bills before a changed bill', () => {
        const internet = bill({ id: 'net', name: 'IndiHome', amount: 350_000 })
        const spotify = bill({ id: 'sp', name: 'Spotify', amount: 55_000 })
        const line = pickSmartLine(input({
            today: '2026-11-09',
            bills: [bill()],
            recentTransactions: [tx({ recurring_bill_id: 'netflix', amount: 65_000, date: '2026-10-23' })],
            dues: [
                due(internet, { dueDates: ['2026-10-15'], nextDue: '2026-10-15', status: 'overdue' }),
                due(spotify, { dueDates: ['2026-11-05'], nextDue: '2026-11-05', status: 'overdue' }),
            ],
        }))
        expect(line?.kind).toBe('bills-overdue')
        expect(line?.parts.map(p => p.text).join('')).toMatch(/^IndiHome and Spotify are overdue: Rp\s405\.000 in all\.$/)
    })

    it('leaves savings accounts alone', () => {
        const line = pickSmartLine(input({
            accounts: [
                account({ id: 's', name: 'Tabungan', balance: -5, role: 'savings' }),
            ],
        }))
        expect(line).toBeNull()
    })
})

describe('daysWithoutEntries', () => {
    it('counts the days since the last entry, from QUIET_DAYS on', () => {
        const txs = [tx({ date: '2026-10-20' }), tx({ date: '2026-10-27' })]
        expect(daysWithoutEntries(txs, '2026-10-10', '2026-11-09')).toBe(13)
        expect(daysWithoutEntries(txs, '2026-10-10', '2026-10-29')).toBeNull()
        expect(daysWithoutEntries(txs, '2026-10-10', `2026-10-${27 + QUIET_DAYS}`)).toBe(QUIET_DAYS)
    })

    it('counts from the period start without an entry, and ignores entries dated ahead', () => {
        expect(daysWithoutEntries([], '2026-11-01', '2026-11-09')).toBe(8)
        expect(daysWithoutEntries([tx({ date: '2026-11-20' })], '2026-11-01', '2026-11-09')).toBe(8)
        expect(daysWithoutEntries([tx({ date: '2026-11-09' })], '2026-11-01', '2026-11-09')).toBeNull()
    })
})

describe('shortBeforePayday', () => {
    const base = {
        today: '2026-10-19',
        days: 14,
        startBalance: 100_000,
        dailyPace: 50_000,
        bills: [],
        dues: [],
        window: { start: '2026-09-25', end: '2026-10-24' },
        debts: [],
    }

    it('finds the first day below zero before payday', () => {
        expect(shortBeforePayday(buildCashOutlook({ ...base, expectedIncome: 5_000_000 }))?.date).toBe('2026-10-22')
    })

    it('is null when payday comes first', () => {
        expect(shortBeforePayday(buildCashOutlook({ ...base, startBalance: 400_000, expectedIncome: 5_000_000 }))).toBeNull()
        expect(shortBeforePayday(null)).toBeNull()
    })
})

describe('overdrawnBy', () => {
    it('is how far below zero, or for a card how far past its limit', () => {
        expect(overdrawnBy(account({ balance: -50_000 }))).toBe(50_000)
        expect(overdrawnBy(account({ balance: 50_000 }))).toBe(0)
        expect(overdrawnBy(account({ role: 'credit', balance: -900_000, credit_limit: 1_000_000 }))).toBe(0)
        expect(overdrawnBy(account({ role: 'credit', balance: -1_200_000, credit_limit: 1_000_000 }))).toBe(200_000)
        expect(overdrawnBy(account({ role: 'credit', balance: -9_000_000, credit_limit: null }))).toBe(0)
    })
})

describe('outlookStartBalance', () => {
    it('starts from everyday money less what is owed on cards, without savings', () => {
        expect(outlookStartBalance([
            account({ balance: 3_000_000 }),
            account({ role: 'credit', balance: -1_000_000, credit_limit: 5_000_000 }),
            account({ role: 'savings', balance: 10_000_000 }),
        ])).toBe(2_000_000)
    })
})

describe('buildCashOutlook', () => {
    const base = {
        today: '2026-10-19',
        days: 14,
        startBalance: 1_000_000,
        dailyPace: 10_000,
        bills: [],
        dues: [],
        window: { start: '2026-09-25', end: '2026-10-24' },
        expectedIncome: 0,
        debts: [],
    }

    it('runs the daily pace from tomorrow', () => {
        const { points } = buildCashOutlook(base)
        expect(points).toHaveLength(15)
        expect(points[0].balance).toBe(1_000_000)
        expect(points[14].balance).toBe(860_000)
    })

    it('takes unpaid bills this period, then every bill after it, and adds paydays', () => {
        const netflix = bill()
        const { points, lowest } = buildCashOutlook({
            ...base,
            dailyPace: 0,
            bills: [netflix],
            dues: [due(netflix)],
            expectedIncome: 5_000_000,
        })
        expect(points.find(p => p.date === '2026-10-23')?.events).toEqual([{ kind: 'bill', label: 'Netflix', amount: -54_000 }])
        expect(points.find(p => p.date === '2026-10-25')?.events[0]).toMatchObject({ kind: 'in', amount: 5_000_000 })
        expect(lowest.balance).toBe(946_000)
    })

    it('does not count a bill already paid this period', () => {
        const netflix = bill()
        const { points } = buildCashOutlook({ ...base, dailyPace: 0, bills: [netflix], dues: [due(netflix, { outstanding: 0, reserved: 0 })] })
        expect(points[points.length - 1].balance).toBe(1_000_000)
    })

    it('counts a late debt today and leaves out a late receivable', () => {
        const { points } = buildCashOutlook({
            ...base,
            dailyPace: 0,
            debts: [
                { type: 'debt', status: 'active', counterparty: 'Andi', remaining_amount: 200_000, due_date: '2026-10-01' },
                { type: 'receivable', status: 'active', counterparty: 'Rina', remaining_amount: 300_000, due_date: '2026-10-01' },
            ],
        })
        expect(points[0].balance).toBe(800_000)
    })
})
