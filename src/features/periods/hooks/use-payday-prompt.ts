import { useSyncExternalStore } from 'react'
import { usePeriods } from '@/queries'
import { toISODate } from '@/lib/helpers'
import { paydayDue, paydaySnoozed, snoozePayday } from '../lib/payday'

// "Not paid yet" hides every prompt on screen at once (the sidebar's and the page's), and
// brings back what Home held back while it showed.
const snoozeListeners = new Set<() => void>()
let snoozeVersion = 0
const subscribeSnooze = (fn: () => void) => {
    snoozeListeners.add(fn)
    return () => { snoozeListeners.delete(fn) }
}
const getSnoozeVersion = () => snoozeVersion

/** "Not paid yet": puts the prompt for this period off until pay is expected, everywhere on screen. */
export function snoozePaydayPrompt(periodId: string, expected: string, today: string = toISODate()): void {
    snoozePayday(periodId, today, expected)
    snoozeVersion++
    snoozeListeners.forEach(fn => fn())
}

/**
 * Whether the "Got paid?" prompt is showing for the running period: payday has come and it
 * wasn't put off today. While it shows, Home holds back warnings that only hold until the
 * new period starts (a cash line "before payday" that has already passed).
 */
export function usePaydayPromptVisible(): boolean {
    const { periods, activePeriod } = usePeriods()
    useSyncExternalStore(subscribeSnooze, getSnoozeVersion)
    const today = toISODate()
    return !!activePeriod && !!paydayDue(activePeriod, periods, today) && !paydaySnoozed(activePeriod.id, today)
}
