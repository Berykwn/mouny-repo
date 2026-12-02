import { getDaysBetween } from '@/lib/helpers'
import { resolveCategoryKind } from '@/lib/category-kind'
import { summarizeTransactions } from '@/lib/period-summary'
import { withSavingsMoves } from '@/lib/savings-moves'
import { isRunning } from '@/features/bills/lib/bills'
import { lastPriceChange, type BillPayment } from '@/features/bills/lib/bill-history'
import { median, type PastPeriod } from './analysis'
import type { RecurringBill } from '@/types'

/**
 * A planner's checkup: four ratios that say whether the money is on solid ground, beyond
 * one period's ups and downs. Every "usual" is the median of the user's own closed periods,
 * each brought to a 30-day month so a 28-day and a 35-day pay period stand side by side.
 * Pure, so each verdict can be tested.
 */

export type CheckStatus = 'good' | 'watch' | 'act' | 'unknown'

/** A pay period is read as a month of this many days. */
export const MONTH_DAYS = 30
/** A period shorter than this (closed early, or a stub) says little about a usual month. */
const MIN_PERIOD_DAYS = 14

/** Planner rules of thumb the checks are held to. */
export const TARGETS = {
    /** Months of needs a safety net should cover: at least the first, ideally the second. */
    safetyMonths: [3, 6] as const,
    /** Share of income going to debt payments: watch above the first, act above the second. */
    debtPaymentShare: [0.2, 0.3] as const,
    /** Everything owed, in months of income: watch above the first, act above the second. */
    debtMonths: [3, 12] as const,
    /** Share of income locked into bills: watch above the first, act above the second. */
    fixedShare: [0.35, 0.5] as const,
    /** Spending growth ahead of income growth, in points: watch above the first, act above the second. */
    creepGap: [0.03, 0.1] as const,
}

/** One closed period's figures, brought to a 30-day month. */
export interface MonthFigures {
    start: string
    income: number
    /** Expenses minus savings. */
    spending: number
    /** Bills: rent, utilities, installments, subscriptions. */
    fixed: number
    /** Everyday spending: food, groceries, transport. */
    daily: number
    lifestyle: number
    /** Paid towards debts (expenses recorded against a debt). */
    debtPaid: number
}

/** A closed period as a month; null while it's open or when it's too short to stand for one. */
export function monthFigures(period: PastPeriod): MonthFigures | null {
    if (!period.end_date) return null
    const days = getDaysBetween(period.start_date, period.end_date) + 1
    if (days < MIN_PERIOD_DAYS) return null
    const scale = MONTH_DAYS / days
    const summary = summarizeTransactions(period.transactions)
    let fixed = 0, daily = 0, lifestyle = 0, debtPaid = 0
    for (const t of withSavingsMoves(period.transactions)) {
        if (t.type !== 'expense') continue
        // Savings rows stand beside real ones and may carry their debt_id; only the real row counts.
        if (t.category?.is_savings) continue
        if (t.debt_id) debtPaid += t.amount
        const kind = resolveCategoryKind(t.category)
        if (kind === 'fixed') fixed += t.amount
        else if (kind === 'lifestyle') lifestyle += t.amount
        else if (kind === 'daily') daily += t.amount
    }
    return {
        start: period.start_date,
        income: summary.income * scale,
        spending: summary.spending * scale,
        fixed: fixed * scale,
        daily: daily * scale,
        lifestyle: lifestyle * scale,
        debtPaid: debtPaid * scale,
    }
}

/** The closed periods as months, oldest first. */
export function monthsOf(periods: PastPeriod[]): MonthFigures[] {
    return periods
        .map(monthFigures)
        .filter((m): m is MonthFigures => m !== null)
        .sort((a, b) => a.start.localeCompare(b.start))
}

/** A usual month: the median of each figure. Null with no closed period to draw from. */
export interface UsualMonth {
    periods: number
    income: number
    spending: number
    fixed: number
    /** Bills plus everyday spending: what a month can't do without. */
    needs: number
    debtPaid: number
    /** Income minus spending: what a usual month keeps. */
    kept: number
}

export function usualMonth(months: MonthFigures[]): UsualMonth | null {
    if (months.length === 0) return null
    const med = (pick: (m: MonthFigures) => number) => median(months.map(pick))!
    const income = med(m => m.income)
    const spending = med(m => m.spending)
    return {
        periods: months.length,
        income,
        spending,
        fixed: med(m => m.fixed),
        needs: med(m => m.fixed + m.daily),
        debtPaid: med(m => m.debtPaid),
        kept: income - spending,
    }
}

const band = (value: number, [watch, act]: readonly [number, number]): CheckStatus =>
    value > act ? 'act' : value > watch ? 'watch' : 'good'

// ---------------------------------------------------------------------------
// 1. Safety net
// ---------------------------------------------------------------------------

export interface SafetyNet {
    status: CheckStatus
    /** In the savings accounts now. */
    saved: number
    /** A usual month's needs. */
    monthlyNeeds: number
    /** How many months of needs the savings cover. */
    months: number
    /** Still to put aside to reach the first target; 0 once there. */
    gap: number
    /** Months to close the gap at what a usual month keeps; null when a month keeps nothing. */
    monthsToTarget: number | null
}

/** Months of needs the savings would carry you through if income stopped. */
export function safetyNet(saved: number, usual: UsualMonth | null): SafetyNet | null {
    if (!usual || usual.needs <= 0) return null
    const months = Math.max(0, saved) / usual.needs
    const [min] = TARGETS.safetyMonths
    const gap = Math.max(0, usual.needs * min - Math.max(0, saved))
    const status: CheckStatus = months >= min ? 'good' : months >= 1 ? 'watch' : 'act'
    return {
        status,
        saved,
        monthlyNeeds: usual.needs,
        months,
        gap,
        monthsToTarget: gap === 0 ? 0 : usual.kept > 0 ? Math.ceil(gap / usual.kept) : null,
    }
}

// ---------------------------------------------------------------------------
// 2. Debt load
// ---------------------------------------------------------------------------

export interface DebtLoad {
    status: CheckStatus
    /** Loans plus what's owed on credit cards. */
    total: number
    loans: number
    cards: number
    /** Share of a usual month's income paid towards debts. */
    paymentShare: number
    /** Everything owed, in months of a usual income. */
    months: number
    /** Months to clear the loans at the usual payments; null with no payments to go on. */
    payoffMonths: number | null
}

export function debtLoad(loans: number, cards: number, usual: UsualMonth | null): DebtLoad | null {
    const total = Math.max(0, loans) + Math.max(0, cards)
    if (!usual || usual.income <= 0) {
        // Debt-free needs no income to judge; anything owed does.
        return total === 0
            ? { status: 'good', total: 0, loans: 0, cards: 0, paymentShare: 0, months: 0, payoffMonths: null }
            : null
    }
    const paymentShare = usual.debtPaid / usual.income
    const months = total / usual.income
    const byPayments = band(paymentShare, TARGETS.debtPaymentShare)
    const bySize = band(months, TARGETS.debtMonths)
    const rank: CheckStatus[] = ['good', 'watch', 'act']
    const status = total === 0 ? 'good' : rank[Math.max(rank.indexOf(byPayments), rank.indexOf(bySize))]
    return {
        status,
        total,
        loans: Math.max(0, loans),
        cards: Math.max(0, cards),
        paymentShare,
        months,
        payoffMonths: loans > 0 && usual.debtPaid > 0 ? Math.ceil(loans / usual.debtPaid) : null,
    }
}

// ---------------------------------------------------------------------------
// 3. Fixed costs and bills
// ---------------------------------------------------------------------------

export interface PriceRise {
    bill: RecurringBill
    from: number
    to: number
    percent: number
    since: string
    /** What the rise adds over a year. */
    extraPerYear: number
}

export interface FixedCosts {
    status: CheckStatus
    /** A usual month's bills. */
    monthlyFixed: number
    /** Share of a usual month's income that goes to bills. */
    share: number
    /** Running bills that cost more at their last payment than before, the biggest first. */
    rises: PriceRise[]
}

/** Running bills whose price went up at a recent payment. */
export function priceRises(bills: RecurringBill[], payments: Map<string, BillPayment[]>, today: string): PriceRise[] {
    return bills
        .filter(b => isRunning(b, today))
        .flatMap(bill => {
            const change = lastPriceChange(payments.get(bill.id) ?? [])
            if (!change || change.percent <= 0) return []
            const perYear = bill.frequency === 'yearly' ? 1 : 12
            return [{ bill, ...change, extraPerYear: (change.to - change.from) * perYear }]
        })
        .sort((a, b) => b.extraPerYear - a.extraPerYear)
}

export function fixedCosts(usual: UsualMonth | null, rises: PriceRise[]): FixedCosts | null {
    if (!usual || usual.income <= 0) return null
    const share = usual.fixed / usual.income
    return { status: band(share, TARGETS.fixedShare), monthlyFixed: usual.fixed, share, rises }
}

// ---------------------------------------------------------------------------
// 4. Lifestyle creep
// ---------------------------------------------------------------------------

/** Closed periods needed to compare an earlier half with a later one. */
export const CREEP_MIN_PERIODS = 4

export interface LifestyleCreep {
    status: CheckStatus
    /** Periods in each half. */
    perHalf: number
    earlier: { income: number; spending: number }
    later: { income: number; spending: number }
    incomeGrowth: number
    spendingGrowth: number
    /** Spending growth minus income growth: above 0, the lifestyle grows faster than the pay. */
    gap: number
}

const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length

/**
 * Everyday and lifestyle spending in the later half of the periods against the earlier
 * half, next to the same for income. Bills are left out: a new rent isn't creep.
 */
export function lifestyleCreep(months: MonthFigures[]): LifestyleCreep | null {
    if (months.length < CREEP_MIN_PERIODS) return null
    const perHalf = Math.floor(months.length / 2)
    const halfOf = (list: MonthFigures[]) => ({
        income: mean(list.map(m => m.income)),
        spending: mean(list.map(m => m.daily + m.lifestyle)),
    })
    const earlier = halfOf(months.slice(0, perHalf))
    const later = halfOf(months.slice(-perHalf))
    if (earlier.income <= 0 || earlier.spending <= 0) return null
    const incomeGrowth = later.income / earlier.income - 1
    const spendingGrowth = later.spending / earlier.spending - 1
    const gap = spendingGrowth - incomeGrowth
    return { status: band(gap, TARGETS.creepGap), perHalf, earlier, later, incomeGrowth, spendingGrowth, gap }
}

// ---------------------------------------------------------------------------
// The verdict
// ---------------------------------------------------------------------------

export type CheckId = 'debt' | 'safety' | 'fixed' | 'creep'

/** A planner's order: costly debt first, then a cushion, then the costs, then the habits. */
export const CHECK_ORDER: CheckId[] = ['debt', 'safety', 'fixed', 'creep']

export interface CheckupSummary {
    healthy: number
    /** Checks with enough data to judge. */
    known: number
    /** The check to work on first; null when every known one is healthy. */
    first: CheckId | null
}

export function checkupSummary(statuses: Record<CheckId, CheckStatus>): CheckupSummary {
    const known = CHECK_ORDER.filter(id => statuses[id] !== 'unknown')
    const first = CHECK_ORDER.find(id => statuses[id] === 'act') ?? CHECK_ORDER.find(id => statuses[id] === 'watch') ?? null
    return { healthy: known.filter(id => statuses[id] === 'good').length, known: known.length, first }
}
