import { lazy, Suspense, useState } from 'react'
import { Banknote } from 'lucide-react'
import { BottomDrawer } from '@/components/bottom-drawer'
import { usePeriods } from '@/queries'
import { formatDateShort, toISODate } from '@/lib/helpers'
import { cn } from '@/lib/utils'
import { addDays } from '@/lib/dates'
import { expectedPayChoices, paydayDue } from '../lib/payday'
import { snoozePaydayPrompt, usePaydayPromptVisible } from '../hooks/use-payday-prompt'
import { useCloseUndone } from '../hooks/use-undo-close'

// The prompt sits in the sidebar on every page; the forms (calendar, recap) load when it's used.
const ClosePeriodForm = lazy(() => import('./close-period-form').then(m => ({ default: m.ClosePeriodForm })))
const OpenPeriodForm = lazy(() => import('./open-period-form').then(m => ({ default: m.OpenPeriodForm })))

type Step = 'close' | 'open' | null

interface PaydayPromptProps {
    /** `card` for a page (Home, Periods); `compact` for the desktop sidebar under the period card. */
    variant?: 'card' | 'compact'
    className?: string
}

/**
 * "Got paid? Start the November period": shown once payday has come for the running period
 * (the day Plan's "Next period about …" starts), so the period doesn't run on as "day 31"
 * with today's entries landing in last month. It opens the close-then-open flow and says,
 * before anything happens, exactly what closing does; "Not paid yet" asks when pay is expected
 * and puts it off until that day.
 */
export function PaydayPrompt({ variant = 'card', className }: PaydayPromptProps) {
    const { periods, activePeriod } = usePeriods()
    const [step, setStep] = useState<Step>(null)
    // The names stay put through the flow, though the period they come from closes halfway.
    const [names, setNames] = useState<{ current: string; next: string } | null>(null)
    const visible = usePaydayPromptVisible()
    // Undone from the close's toast while "open the next one" was up: nothing to open now.
    useCloseUndone(() => setStep(null))

    const today = toISODate()
    const due = paydayDue(activePeriod, periods, today)

    const start = () => {
        if (!due) return
        setNames({ current: due.current, next: due.next })
        setStep('close')
    }
    // "Not paid yet" asks when, so a week's delay is one answer, not a prompt every morning.
    const [asking, setAsking] = useState(false)
    const putOff = (expected: string) => {
        if (!activePeriod) return
        setAsking(false)
        snoozePaydayPrompt(activePeriod.id, expected, today)
    }

    const sinceWhen = due && (due.daysLate === 0 ? 'Payday is today' : `Payday was due ${formatDateShort(due.expected)}`)

    return (
        <>
            {visible && due && (variant === 'compact' ? (
                <div className={cn('rounded-[12px] border border-line p-3', className)}>
                    <p className="text-[13px] font-semibold text-ink">Got paid?</p>
                    <p className="mt-0.5 text-[12px] leading-snug text-subtle-ink">{sinceWhen}, going by your last period.</p>
                    {asking ? <WhenExpected today={today} onPick={putOff} onBack={() => setAsking(false)} compact /> : <>
                        <button
                            type="button"
                            onClick={start}
                            className="mt-2.5 w-full h-9 rounded-[10px] bg-action text-on-action text-[13px] font-semibold hover:bg-action/90 transition-colors"
                        >
                            Start the {due.next} period
                        </button>
                        <button type="button" onClick={() => setAsking(true)} className="mt-1 w-full h-8 text-[12.5px] font-medium text-muted-ink hover:text-ink transition-colors">
                            Not paid yet
                        </button>
                    </>}
                </div>
            ) : (
                <section aria-label="Payday" className={cn('rounded-[18px] bg-brand-tint p-4', className)}>
                    <div className="flex items-start gap-3">
                        <span className="w-9 h-9 rounded-full bg-surface flex items-center justify-center shrink-0 text-brand">
                            <Banknote aria-hidden="true" className="w-[18px] h-[18px]" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="text-[15.5px] font-semibold text-ink">Got paid? Start the {due.next} period</p>
                            <p className="mt-0.5 text-[13.5px] leading-snug text-muted-ink">
                                {sinceWhen}, going by your last period. Until you start {due.next}, new entries still go into {due.current}.
                            </p>
                        </div>
                    </div>
                    {asking ? <WhenExpected today={today} onPick={putOff} onBack={() => setAsking(false)} /> : (
                        <div className="mt-3.5 grid grid-cols-[1fr_auto] gap-2">
                            <button
                                type="button"
                                onClick={start}
                                className="h-11 rounded-[12px] bg-action text-on-action text-[14px] font-semibold hover:bg-action/90 transition-colors"
                            >
                                Start {due.next}
                            </button>
                            <button
                                type="button"
                                onClick={() => setAsking(true)}
                                className="h-11 px-4 rounded-[12px] bg-surface text-[14px] font-semibold text-ink hover:bg-surface-hover transition-colors"
                            >
                                Not paid yet
                            </button>
                        </div>
                    )}
                </section>
            ))}

            <BottomDrawer
                open={step === 'close'}
                onClose={() => setStep(null)}
                title={names ? `Close ${names.current}, start ${names.next}` : 'Close period'}
            >
                {step === 'close' && activePeriod && names && (
                    <div className="space-y-5">
                        <WhatHappens current={names.current} next={names.next} />
                        <Suspense fallback={null}>
                            <ClosePeriodForm
                                period={activePeriod}
                                onSuccess={() => setStep(null)}
                                onClosed={openNext => { if (openNext) setStep('open') }}
                            />
                        </Suspense>
                    </div>
                )}
            </BottomDrawer>
            <BottomDrawer
                open={step === 'open'}
                onClose={() => setStep(null)}
                title={names ? `Open the ${names.next} period` : 'Open a period'}
            >
                {step === 'open' && (
                    <Suspense fallback={null}>
                        <OpenPeriodForm onSuccess={() => setStep(null)} />
                    </Suspense>
                )}
            </BottomDrawer>
        </>
    )
}

/**
 * "When do you expect it?": tomorrow, the coming Monday, or any later day. The prompt stays
 * away until then and comes back that morning.
 */
function WhenExpected({ today, onPick, onBack, compact = false }: {
    today: string
    onPick: (expected: string) => void
    onBack: () => void
    compact?: boolean
}) {
    const choices = expectedPayChoices(today)
    const chip = cn(
        'rounded-[10px] bg-surface font-semibold text-ink hover:bg-surface-hover transition-colors',
        compact ? 'h-8 px-2.5 text-[12.5px] border border-line' : 'h-10 px-3.5 text-[13.5px]'
    )
    return (
        <div role="group" aria-label="When do you expect your pay?" className={compact ? 'mt-2.5' : 'mt-3.5'}>
            <p className={cn('font-semibold text-ink', compact ? 'text-[12.5px]' : 'text-[13.5px]')}>When do you expect it?</p>
            <div className="mt-2 flex flex-wrap gap-2">
                {choices.map(c => (
                    <button key={c.date} type="button" onClick={() => onPick(c.date)} className={chip}>{c.label}</button>
                ))}
                {/* Any later day: the native picker, so a phone shows its own calendar. */}
                <label className={cn(chip, 'relative inline-flex items-center cursor-pointer')}>
                    Pick a date
                    <input
                        type="date"
                        min={addDays(today, 1)}
                        aria-label="Expected pay date"
                        onChange={e => { if (e.target.value) onPick(e.target.value) }}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                </label>
            </div>
            <button
                type="button"
                onClick={onBack}
                className={cn('mt-1.5 font-medium text-muted-ink hover:text-ink transition-colors', compact ? 'h-7 text-[12px]' : 'h-8 text-[12.5px]')}
            >
                Back
            </button>
        </div>
    )
}

/** The sheet says what closing does before the button does it. */
export function WhatHappens({ current, next }: { current: string; next: string }) {
    const lines: [string, string][] = [
        [`${current} closes.`, `It ends on the closing date below (today unless you change it), and its numbers and the balance across your accounts are kept as they are. Changed your mind? Undo it until you record something in ${next}.`],
        [`Then you open ${next}.`, 'Pick the pay date and, if you know it, how much came in. Leave “Open the next period right away” on and it comes up next.'],
        [`New entries go into ${next}.`, `What’s already in ${current} stays there.`],
    ]
    return (
        <div className="rounded-[14px] bg-line-soft p-3.5">
            <p className="text-[13px] font-semibold text-ink">What happens</p>
            <ol className="mt-2 space-y-2">
                {lines.map(([head, body], i) => (
                    <li key={head} className="flex gap-2.5 text-[13.5px] leading-snug">
                        <span className="w-5 h-5 rounded-full bg-surface text-[11.5px] font-semibold text-ink flex items-center justify-center shrink-0 tabular-nums">{i + 1}</span>
                        <span className="text-muted-ink"><b className="font-semibold text-ink">{head}</b> {body}</span>
                    </li>
                ))}
            </ol>
            <p className="mt-2.5 text-[12.5px] text-subtle-ink">Not paid yet? Leave it; {current} keeps running.</p>
        </div>
    )
}
