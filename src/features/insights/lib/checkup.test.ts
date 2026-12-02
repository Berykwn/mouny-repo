import { describe, expect, it } from 'vitest'
import { tx } from '@/test/fixtures'
import type { RecurringBill } from '@/types'
import type { PastPeriod } from './analysis'
import {
    checkupSummary, debtLoad, fixedCosts, lifestyleCreep, monthFigures, monthsOf, priceRises, safetyNet, usualMonth,
    type MonthFigures, type UsualMonth,
} from './checkup'

const RENT = { id: 'rent', name: 'Rent', kind: 'fixed' }
const FOOD = { id: 'food', name: 'Food', kind: 'daily' }
const FUN = { id: 'fun', name: 'Shopping', kind: 'lifestyle' }
const SAVE = { id: 'save', name: 'Savings', kind: 'savings', is_savings: true }

/** A 30-day closed period from its transactions. */
function past(start: string, end: string, rows: Parameters<typeof tx>[0][]): PastPeriod {
    return { start_date: start, end_date: end, transactions: rows.map(r => tx({ date: start, ...r })) }
}

function usual(overrides: Partial<UsualMonth> = {}): UsualMonth {
    return { periods: 3, income: 10_000_000, spending: 6_000_000, fixed: 3_000_000, needs: 5_000_000, debtPaid: 0, kept: 4_000_000, ...overrides }
}

function month(start: string, income: number, daily: number, lifestyle = 0): MonthFigures {
    return { start, income, spending: daily + lifestyle, fixed: 0, daily, lifestyle, debtPaid: 0 }
}

describe('monthFigures', () => {
    it('splits a closed period by kind and counts debt payments', () => {
        const m = monthFigures(past('2026-09-01', '2026-09-30', [
            { type: 'income', amount: 10_000_000 },
            { amount: 3_000_000, category: RENT },
            { amount: 1_500_000, category: FOOD },
            { amount: 500_000, category: FUN },
            { amount: 1_000_000, category: SAVE },
            { amount: 800_000, debt_id: 'd1', category: { id: 'loan', name: 'Loan', kind: 'fixed' } },
        ]))!
        expect(m.income).toBe(10_000_000)
        expect(m.fixed).toBe(3_800_000)
        expect(m.daily).toBe(1_500_000)
        expect(m.lifestyle).toBe(500_000)
        expect(m.debtPaid).toBe(800_000)
        // Savings aren't spending.
        expect(m.spending).toBe(5_800_000)
    })

    it('brings a longer period to a 30-day month', () => {
        const m = monthFigures(past('2026-09-01', '2026-10-30', [{ type: 'income', amount: 12_000_000 }]))!
        expect(m.income).toBe(6_000_000)
    })

    it('skips open and very short periods', () => {
        expect(monthFigures({ start_date: '2026-09-01', end_date: null, transactions: [] })).toBeNull()
        expect(monthFigures(past('2026-09-01', '2026-09-05', []))).toBeNull()
    })

    it('puts months oldest first', () => {
        const ms = monthsOf([past('2026-10-01', '2026-10-30', []), past('2026-08-01', '2026-08-30', [])])
        expect(ms.map(m => m.start)).toEqual(['2026-08-01', '2026-10-01'])
    })
})

describe('usualMonth', () => {
    it('takes the median of each figure', () => {
        const u = usualMonth([month('a', 9_000_000, 1_000_000), month('b', 10_000_000, 2_000_000), month('c', 30_000_000, 3_000_000)])!
        expect(u.income).toBe(10_000_000)
        expect(u.needs).toBe(2_000_000)
        expect(u.kept).toBe(8_000_000)
    })

    it('is null without a closed period', () => {
        expect(usualMonth([])).toBeNull()
    })
})

describe('safetyNet', () => {
    it('counts months of needs the savings cover', () => {
        const s = safetyNet(20_000_000, usual())!
        expect(s.months).toBe(4)
        expect(s.status).toBe('good')
        expect(s.gap).toBe(0)
    })

    it('says how long to the first target at the usual pace', () => {
        const s = safetyNet(5_000_000, usual({ kept: 2_000_000 }))!
        expect(s.status).toBe('watch')
        expect(s.gap).toBe(10_000_000)
        expect(s.monthsToTarget).toBe(5)
    })

    it('asks to act under a month, with no date when nothing is kept', () => {
        const s = safetyNet(0, usual({ kept: -500_000 }))!
        expect(s.status).toBe('act')
        expect(s.monthsToTarget).toBeNull()
    })

    it('needs a usual month with needs', () => {
        expect(safetyNet(1_000_000, null)).toBeNull()
        expect(safetyNet(1_000_000, usual({ needs: 0 }))).toBeNull()
    })
})

describe('debtLoad', () => {
    it('is healthy with no debt, even without income history', () => {
        expect(debtLoad(0, 0, null)!.status).toBe('good')
        expect(debtLoad(0, 0, usual())!.status).toBe('good')
    })

    it('flags payments above 30% of income', () => {
        const d = debtLoad(10_000_000, 0, usual({ debtPaid: 3_500_000 }))!
        expect(d.paymentShare).toBeCloseTo(0.35)
        expect(d.status).toBe('act')
        expect(d.payoffMonths).toBe(3)
    })

    it('flags a large balance even with small payments, cards included', () => {
        const d = debtLoad(30_000_000, 5_000_000, usual({ debtPaid: 500_000 }))!
        expect(d.total).toBe(35_000_000)
        expect(d.months).toBeCloseTo(3.5)
        expect(d.status).toBe('watch')
    })

    it('stays healthy for a small, steadily paid debt', () => {
        expect(debtLoad(2_000_000, 0, usual({ debtPaid: 1_000_000 }))!.status).toBe('good')
    })

    it('cannot judge debt without income to weigh it against', () => {
        expect(debtLoad(1_000_000, 0, null)).toBeNull()
    })
})

describe('fixedCosts', () => {
    it('bands the share of income locked into bills', () => {
        expect(fixedCosts(usual({ fixed: 3_000_000 }), [])!.status).toBe('good')
        expect(fixedCosts(usual({ fixed: 4_000_000 }), [])!.status).toBe('watch')
        expect(fixedCosts(usual({ fixed: 6_000_000 }), [])!.status).toBe('act')
        expect(fixedCosts(usual({ income: 0 }), [])).toBeNull()
    })
})

describe('priceRises', () => {
    const bill = (id: string, overrides: Partial<RecurringBill> = {}): RecurringBill => ({
        id, name: id, amount: 100_000, frequency: 'monthly', kind: 'subscription', paused: false, ends_on: null,
        starts_on: '2026-01-01', due_day: 1, due_month: null, account_id: null, category_id: null,
        created_at: '2026-01-01', user_id: 'user-1', ...overrides,
    })
    const pay = (date: string, amount: number) => ({ id: date, date, amount, account: null })

    it('lists running bills that went up, the costliest rise first', () => {
        const payments = new Map([
            ['net', [pay('2026-08-01', 300_000), pay('2026-09-01', 350_000)]],
            ['tv', [pay('2026-08-01', 50_000), pay('2026-09-01', 60_000)]],
            ['gym', [pay('2026-08-01', 200_000), pay('2026-09-01', 180_000)]],
            ['old', [pay('2026-08-01', 100_000), pay('2026-09-01', 200_000)]],
        ])
        const rises = priceRises([bill('net'), bill('tv'), bill('gym'), bill('old', { paused: true })], payments, '2026-10-01')
        expect(rises.map(r => r.bill.id)).toEqual(['net', 'tv'])
        expect(rises[0].extraPerYear).toBe(600_000)
    })
})

describe('lifestyleCreep', () => {
    it('flags spending growing faster than income', () => {
        const c = lifestyleCreep([
            month('1', 10_000_000, 2_000_000), month('2', 10_000_000, 2_000_000),
            month('3', 10_500_000, 2_600_000), month('4', 10_500_000, 2_600_000),
        ])!
        expect(c.incomeGrowth).toBeCloseTo(0.05)
        expect(c.spendingGrowth).toBeCloseTo(0.3)
        expect(c.status).toBe('act')
    })

    it('is healthy when spending keeps pace with or below income', () => {
        const c = lifestyleCreep([
            month('1', 10_000_000, 2_000_000), month('2', 10_000_000, 2_000_000),
            month('3', 12_000_000, 2_200_000), month('4', 12_000_000, 2_200_000), month('5', 12_000_000, 2_200_000),
        ])!
        expect(c.perHalf).toBe(2)
        expect(c.status).toBe('good')
    })

    it('needs four closed periods', () => {
        expect(lifestyleCreep([month('1', 1, 1), month('2', 1, 1), month('3', 1, 1)])).toBeNull()
    })
})

describe('checkupSummary', () => {
    it('picks the first check to act on in planner order', () => {
        expect(checkupSummary({ debt: 'watch', safety: 'act', fixed: 'act', creep: 'good' }))
            .toEqual({ healthy: 1, known: 4, first: 'safety' })
    })

    it('falls back to a watch, and leaves unknowns out of the count', () => {
        expect(checkupSummary({ debt: 'good', safety: 'unknown', fixed: 'good', creep: 'watch' }))
            .toEqual({ healthy: 2, known: 3, first: 'creep' })
    })

    it('has nothing to fix when all known checks are healthy', () => {
        expect(checkupSummary({ debt: 'good', safety: 'good', fixed: 'good', creep: 'unknown' }).first).toBeNull()
    })
})
