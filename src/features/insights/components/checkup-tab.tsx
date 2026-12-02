import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useBills } from '@/queries'
import { balanceBreakdown } from '@/lib/account-roles'
import { formatCurrency, formatShortCurrency, toISODate } from '@/lib/helpers'
import { cn } from '@/lib/utils'
import { paymentsByBill } from '@/features/bills/lib/bill-history'
import type { OverviewData } from '@/types/overview.types'
import type { PastPeriod } from '../lib/analysis'
import {
    checkupSummary, CREEP_MIN_PERIODS, debtLoad, fixedCosts, lifestyleCreep, monthsOf, priceRises, safetyNet, TARGETS, usualMonth,
    type CheckId, type CheckStatus,
} from '../lib/checkup'
import { BlockNote, Em, InsightBlock } from './insight-block'

interface CheckupTabProps {
    data: OverviewData
    /** Closed periods before the selected one; null while they load. */
    history: PastPeriod[] | null
}

const pct = (share: number) => `${Math.round(share * 100)}%`
const signedPct = (share: number) => `${share >= 0 ? '+' : '−'}${Math.abs(Math.round(share * 100))}%`
const monthsText = (n: number) => `${n} month${n === 1 ? '' : 's'}`
/** "2.4 months", one decimal, a whole number without it. */
const monthsFloat = (n: number) => {
    const r = Math.round(n * 10) / 10
    return `${Number.isInteger(r) ? r : r.toFixed(1)} month${r === 1 ? '' : 's'}`
}

const STATUS_META: Record<CheckStatus, { label: string; className: string }> = {
    good: { label: 'Healthy', className: 'bg-brand-tint text-brand-ink' },
    watch: { label: 'Watch', className: 'bg-warning-soft text-warning-ink' },
    act: { label: 'Act now', className: 'bg-negative-soft text-negative-ink' },
    unknown: { label: 'Not enough data', className: 'bg-surface-hover text-muted-ink' },
}

const CHECK_NAME: Record<CheckId, string> = {
    debt: 'Debt load',
    safety: 'Safety net',
    fixed: 'Fixed costs',
    creep: 'Lifestyle creep',
}

/**
 * A planner's checkup: is the money on solid ground beyond this one period? Four checks,
 * each with a verdict, the number behind it against a rule of thumb, and one next step.
 */
export function CheckupTab({ data, history }: CheckupTabProps) {
    const today = toISODate()
    const { data: bills } = useBills()
    const { saved, owed } = balanceBreakdown(data.accounts)

    // The selected period counts once it's closed; an open one's numbers are still moving.
    const closed = useMemo((): PastPeriod[] => {
        const own = data.period.status === 'closed' && data.period.end_date
            ? [{ start_date: data.period.start_date, end_date: data.period.end_date, transactions: data.transactions }]
            : []
        return [...own, ...(history ?? [])]
    }, [data.period, data.transactions, history])
    const months = useMemo(() => monthsOf(closed), [closed])
    const usual = useMemo(() => usualMonth(months), [months])

    const rises = useMemo(() => {
        const payments = paymentsByBill([data.transactions, ...(history ?? []).map(p => p.transactions)])
        return priceRises(bills ?? [], payments, today)
    }, [bills, data.transactions, history, today])

    const safety = safetyNet(saved, usual)
    const debt = data.totalDebt === null ? null : debtLoad(data.totalDebt, owed, usual)
    const fixed = fixedCosts(usual, rises)
    const creep = useMemo(() => lifestyleCreep(months), [months])

    const statuses: Record<CheckId, CheckStatus> = {
        debt: debt?.status ?? 'unknown',
        safety: safety?.status ?? 'unknown',
        fixed: fixed?.status ?? 'unknown',
        creep: creep?.status ?? 'unknown',
    }
    const summary = checkupSummary(statuses)

    if (history === null) return <div className="pt-4"><BlockNote>Loading your earlier periods…</BlockNote></div>
    if (!usual) return (
        <div className="py-6">
            <p className="text-[15px] font-semibold text-ink">Close your first period to get a checkup</p>
            <p className="mt-1 text-[13px] text-muted-ink leading-relaxed">
                The checkup weighs your savings and debts against a usual month, and a usual month needs at least one closed pay period.
            </p>
        </div>
    )

    const basis = `Your usual month is the median of your last ${usual.periods === 1 ? 'closed period' : `${usual.periods} closed periods`}, each brought to 30 days.`

    return (
        <div className="lg:grid lg:grid-cols-2 lg:gap-4 lg:items-start">
            <InsightBlock
                kicker="Checkup"
                className="lg:col-span-2"
                title={summary.known === 0
                    ? 'Not enough history yet to judge.'
                    : summary.first === null
                        ? <><Em>All {summary.known} checks look healthy.</Em> Keep doing what you’re doing.</>
                        : <>{summary.healthy} of {summary.known} checks look healthy. Start with your <Em tone={statuses[summary.first] === 'act' ? 'negative' : 'warning'}>{CHECK_NAME[summary.first].toLowerCase()}</Em>.</>}
                sub="Beyond this period: whether your money is on solid ground, held to the rules of thumb a financial planner uses."
                how={<>{basis} Savings, debts and card balances are as they are today. Checks are ranked the way a planner would tackle them: costly debt first, then a cushion, then fixed costs, then habits.</>}
            >
                <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                    {(['debt', 'safety', 'fixed', 'creep'] as CheckId[]).map(id => (
                        <li key={id}>
                            <a href={`#checkup-${id}`} className="flex h-full flex-col gap-1.5 rounded-[14px] border border-line p-3 hover:bg-surface-hover">
                                <span className="text-[13px] font-semibold text-ink">{CHECK_NAME[id]}</span>
                                <StatusPill status={statuses[id]} />
                            </a>
                        </li>
                    ))}
                </ul>
            </InsightBlock>

            {/* 1. Debt */}
            <div id="checkup-debt" className="scroll-mt-20">
                <InsightBlock
                    kicker="Debt load"
                    title={debt === null
                        ? data.totalDebt === null ? 'Your debts didn’t load.' : 'Record some income to weigh your debts against.'
                        : debt.total === 0
                            ? <><Em>No debt.</Em> Every rupiah of income is yours to direct.</>
                            : <>You owe <Em tone={tone(debt.status)}>{formatShortCurrency(debt.total)}</Em>, about {monthsFloat(debt.months)} of income{debt.paymentShare > 0 && <>, and repayments take {pct(debt.paymentShare)} of it</>}.</>}
                    sub={debt && debt.total > 0 ? debtNext(debt) : undefined}
                    how={<>
                        Debt is your loans plus what’s owed on credit cards today. Repayments are expenses recorded against a debt in a usual month.
                        Healthy keeps repayments at or under {pct(TARGETS.debtPaymentShare[0])} of income (banks cap installments at {pct(TARGETS.debtPaymentShare[1])}) and everything owed under {TARGETS.debtMonths[0]} months of income.
                    </>}
                >
                    {debt && debt.total > 0 && <>
                        <StatusPill status={debt.status} />
                        <Meter
                            className="mt-3"
                            label="Repayments, share of income"
                            value={debt.paymentShare * 100}
                            max={50}
                            marks={[{ at: 20, label: '20%' }, { at: 30, label: '30%' }]}
                            status={band3(debt.paymentShare, TARGETS.debtPaymentShare)}
                            display={pct(debt.paymentShare)}
                        />
                        <Facts rows={[
                            ['Loans', formatCurrency(debt.loans)],
                            ['On credit cards', formatCurrency(debt.cards)],
                            ['Clear the loans at your usual pace', debt.payoffMonths === null ? (debt.loans > 0 ? 'No repayments yet' : '—') : `in ${monthsText(debt.payoffMonths)}`],
                        ]} />
                    </>}
                </InsightBlock>
            </div>

            {/* 2. Safety net */}
            <div id="checkup-safety" className="scroll-mt-20">
                <InsightBlock
                    kicker="Safety net"
                    title={safety === null
                        ? 'Record your bills and everyday spending to size a safety net.'
                        : <>If your income stopped, your savings would cover <Em tone={tone(safety.status)}>{monthsFloat(safety.months)}</Em> of needs.</>}
                    sub={safety ? safetyNext(safety) : undefined}
                    how={<>
                        Savings are the balances of your savings accounts today. Needs are a usual month’s bills plus everyday spending; lifestyle spending is left out because it can stop in a pinch.
                        Planners aim for {TARGETS.safetyMonths[0]}–{TARGETS.safetyMonths[1]} months; {TARGETS.safetyMonths[1]} if your income varies.
                    </>}
                >
                    {safety && <>
                        <StatusPill status={safety.status} />
                        <Meter
                            className="mt-3"
                            label="Months of needs covered"
                            value={safety.months}
                            max={Math.max(TARGETS.safetyMonths[1] * 1.25, safety.months)}
                            marks={[{ at: 3, label: '3 mo' }, { at: 6, label: '6 mo' }]}
                            status={safety.status}
                            display={monthsFloat(safety.months)}
                            higherIsBetter
                        />
                        <Facts rows={[
                            ['In savings', formatCurrency(safety.saved)],
                            ['Needs in a usual month', formatCurrency(safety.monthlyNeeds)],
                            [`Target (${TARGETS.safetyMonths[0]} months)`, formatCurrency(safety.monthlyNeeds * TARGETS.safetyMonths[0])],
                        ]} />
                    </>}
                </InsightBlock>
            </div>

            {/* 3. Fixed costs */}
            <div id="checkup-fixed" className="scroll-mt-20">
                <InsightBlock
                    kicker="Fixed costs"
                    title={fixed === null
                        ? 'Record some income to weigh your bills against.'
                        : <>Bills take <Em tone={tone(fixed.status)}>{pct(fixed.share)} of your income</Em> before you’ve chosen to spend a rupiah.</>}
                    sub={fixed ? fixedNext(fixed) : undefined}
                    how={<>
                        Bills are expenses in categories of the Bills kind (rent, utilities, installments, subscriptions) in a usual month.
                        Under {pct(TARGETS.fixedShare[0])} leaves room to move; over {pct(TARGETS.fixedShare[1])}, a small shock squeezes everything else.
                        A price rise compares a bill’s last payment with the one before.
                    </>}
                >
                    {fixed && <>
                        <StatusPill status={fixed.status} />
                        <Meter
                            className="mt-3"
                            label="Bills, share of income"
                            value={fixed.share * 100}
                            max={Math.max(80, fixed.share * 100)}
                            marks={[{ at: 35, label: '35%' }, { at: 50, label: '50%' }]}
                            status={fixed.status}
                            display={pct(fixed.share)}
                        />
                        <Facts rows={[['Bills in a usual month', formatCurrency(fixed.monthlyFixed)]]} />
                        {fixed.rises.length > 0 && (
                            <div className="mt-4">
                                <p className="text-[12.5px] font-semibold text-ink">Bills that went up</p>
                                <ul className="mt-1.5 divide-y divide-line-soft">
                                    {fixed.rises.slice(0, 4).map(r => (
                                        <li key={r.bill.id} className="flex items-baseline justify-between gap-3 py-2 text-[13px]">
                                            <span className="min-w-0 truncate text-ink">{r.bill.name}</span>
                                            <span className="shrink-0 tabular-nums text-muted-ink">
                                                {formatShortCurrency(r.from)} → {formatShortCurrency(r.to)} <span className="text-negative">(+{r.percent}%)</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                <Link to="/bills" className="mt-1 inline-block text-[13px] font-semibold text-brand-ink hover:text-brand">Review bills</Link>
                            </div>
                        )}
                    </>}
                </InsightBlock>
            </div>

            {/* 4. Lifestyle creep */}
            <div id="checkup-creep" className="scroll-mt-20">
                <InsightBlock
                    kicker="Lifestyle creep"
                    title={creep === null
                        ? `Needs ${CREEP_MIN_PERIODS} closed periods to spot a trend; you have ${months.length}.`
                        : creep.status === 'good'
                            ? <>Your everyday and lifestyle spending <Em>is keeping within your income’s growth</Em>.</>
                            : <>Everyday and lifestyle spending grew <Em tone={tone(creep.status)}>{signedPct(creep.spendingGrowth)}</Em> while income grew {signedPct(creep.incomeGrowth)}.</>}
                    sub={creep ? creepNext(creep) : undefined}
                    how={<>
                        Your last {creep ? creep.perHalf * 2 : CREEP_MIN_PERIODS}+ closed periods split into an earlier and a later half, each averaged as a 30-day month.
                        Bills are left out, so a new rent or a price rise isn’t mistaken for creep. Spending growing more than {Math.round(TARGETS.creepGap[0] * 100)} points faster than income is worth watching.
                    </>}
                >
                    {creep && <>
                        <StatusPill status={creep.status} />
                        <div className="mt-3 grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-1.5 text-[13px] tabular-nums">
                            <span />
                            <span className="text-[11.5px] text-muted-ink">Earlier {creep.perHalf} periods</span>
                            <span className="text-[11.5px] text-muted-ink">Later {creep.perHalf} periods</span>
                            <span className="text-muted-ink">Income</span>
                            <span className="text-ink">{formatShortCurrency(creep.earlier.income)}</span>
                            <span className="text-ink">{formatShortCurrency(creep.later.income)} <span className="text-muted-ink">({signedPct(creep.incomeGrowth)})</span></span>
                            <span className="text-muted-ink">Spending</span>
                            <span className="text-ink">{formatShortCurrency(creep.earlier.spending)}</span>
                            <span className="text-ink">{formatShortCurrency(creep.later.spending)} <span className={creep.status === 'good' ? 'text-muted-ink' : 'text-negative'}>({signedPct(creep.spendingGrowth)})</span></span>
                        </div>
                    </>}
                </InsightBlock>
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------
// Next steps: one concrete thing to do, in a planner's words.
// ---------------------------------------------------------------------------

function debtNext(d: NonNullable<ReturnType<typeof debtLoad>>): string {
    if (d.cards > 0 && d.status !== 'good') return `Next step: clear the ${formatShortCurrency(d.cards)} on your cards first. Card interest usually costs more than any other debt.`
    if (d.status === 'act') return 'Next step: take on no new installments, and put anything kept each period towards the smallest debt to free up a repayment.'
    if (d.status === 'watch') return 'Next step: hold off on new debt until repayments fall under 20% of income.'
    return d.payoffMonths !== null ? `On track: at your usual repayments the loans are gone in ${monthsText(d.payoffMonths)}.` : 'Manageable. Keep repayments steady.'
}

function safetyNext(s: NonNullable<ReturnType<typeof safetyNet>>): string {
    if (s.gap === 0) return s.months >= TARGETS.safetyMonths[1]
        ? 'Fully cushioned. Money beyond this can go to goals or wishes.'
        : `Past the first target. Growing it to ${TARGETS.safetyMonths[1]} months makes a job change or a big repair a non-event.`
    const base = `Next step: put aside ${formatShortCurrency(s.gap)} more to reach ${TARGETS.safetyMonths[0]} months`
    return s.monthsToTarget !== null
        ? `${base}; at what you usually keep, that’s about ${monthsText(s.monthsToTarget)}. Move it into a savings account on payday, before spending starts.`
        : `${base}. Your usual month keeps nothing yet, so start with a small fixed transfer on payday.`
}

function fixedNext(f: NonNullable<ReturnType<typeof fixedCosts>>): string {
    const rise = f.rises[0]
    if (rise) return `Next step: ${rise.bill.name} went up ${rise.percent}%, adding ${formatShortCurrency(rise.extraPerYear)} a year. Check whether it’s still worth it, or switch plans.`
    if (f.status === 'act') return 'Next step: list every bill and cancel or downgrade one. A fixed cut saves every month without any willpower.'
    if (f.status === 'watch') return 'Next step: before adding a new subscription or installment, drop an old one.'
    return 'Plenty of room: your bills leave most of your income free to direct.'
}

function creepNext(c: NonNullable<ReturnType<typeof lifestyleCreep>>): string {
    if (c.status === 'good') return c.incomeGrowth > 0.03
        ? 'Your income is growing faster than your spending: send the difference to savings so it doesn’t drift away.'
        : 'Spending is steady. That’s what keeps a cushion growing.'
    return 'Next step: when income rises, decide where the raise goes on payday (savings first) before everyday spending absorbs it.'
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

const tone = (status: CheckStatus) => status === 'act' ? 'negative' : status === 'watch' ? 'warning' : 'brand'
const band3 = (value: number, [watch, act]: readonly [number, number]): CheckStatus =>
    value > act ? 'act' : value > watch ? 'watch' : 'good'

function StatusPill({ status }: { status: CheckStatus }) {
    const meta = STATUS_META[status]
    return <span className={cn('inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', meta.className)}>{meta.label}</span>
}

const FILL: Record<CheckStatus, string> = {
    good: 'bg-brand',
    watch: 'bg-warning',
    act: 'bg-negative',
    unknown: 'bg-muted-ink',
}

/** A bar against a rule of thumb: the value's fill, with tick marks at the targets. */
function Meter({ label, value, max, marks, status, display, higherIsBetter = false, className }: {
    label: string
    value: number
    max: number
    marks: { at: number; label: string }[]
    status: CheckStatus
    display: string
    /** Read for screen readers: whether more is the good direction. */
    higherIsBetter?: boolean
    className?: string
}) {
    const at = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`
    return (
        <div className={className}>
            <div className="flex items-baseline justify-between gap-3">
                <span className="text-[12.5px] text-muted-ink">{label}</span>
                <span className="text-[13px] font-semibold tabular-nums text-ink">{display}</span>
            </div>
            <div
                role="meter"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={value}
                aria-valuetext={`${display}; ${higherIsBetter ? 'higher' : 'lower'} is better`}
                className="relative mt-2 h-2.5 rounded-full bg-line-soft"
            >
                <div className={cn('h-full rounded-full', FILL[status])} style={{ width: at(value) }} />
                {marks.map(m => (
                    <span key={m.at} aria-hidden="true" className="absolute -top-1 h-[18px] w-px bg-ink/50" style={{ left: at(m.at) }} />
                ))}
            </div>
            <div aria-hidden="true" className="relative mt-1 h-4 text-[10.5px] text-muted-ink">
                {marks.map(m => (
                    <span key={m.at} className="absolute -translate-x-1/2 tabular-nums" style={{ left: at(m.at) }}>{m.label}</span>
                ))}
            </div>
        </div>
    )
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
    return (
        <dl className="mt-3 divide-y divide-line-soft">
            {rows.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 py-2 text-[13px]">
                    <dt className="text-muted-ink">{k}</dt>
                    <dd className="tabular-nums text-ink">{v}</dd>
                </div>
            ))}
        </dl>
    )
}
