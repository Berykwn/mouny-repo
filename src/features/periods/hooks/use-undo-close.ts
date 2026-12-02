import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { usePeriods, usePeriodTransactions } from '@/queries'
import { payPeriodsService } from '@/services/pay-periods.service'
import { usePeriodStore } from '@/stores/period-store'
import { periodName } from '@/lib/period-name'

// Told when a close is undone, so an "open the next period" sheet still up can go: the
// period it would follow is running again. An event, not the period list, because that
// list is stale for a moment after any write.
const undoneListeners = new Set<() => void>()

/** Calls `fn` whenever a close is undone, while the component is mounted. */
export function useCloseUndone(fn: () => void) {
    const latest = useRef(fn)
    useEffect(() => { latest.current = fn })
    useEffect(() => {
        const listener = () => latest.current()
        undoneListeners.add(listener)
        return () => { undoneListeners.delete(listener) }
    }, [])
}

/**
 * Takes the last close back: the newest closed period runs again and an empty period opened
 * after it goes. Toasts the outcome; true when it worked.
 */
export async function undoLastClose(): Promise<boolean> {
    const { data, error } = await payPeriodsService.reopenLast()
    if (error || !data) {
        toast.error(error ?? 'The close couldn’t be undone.')
        return false
    }
    // Home and Ledger follow the running period again rather than an old pick.
    usePeriodStore.getState().setSelectedPeriodId(null)
    undoneListeners.forEach(fn => fn())
    toast.success(`${periodName(data)} is running again.`)
    return true
}

/**
 * Whether the last close can be undone right now: there's a closed period, and nothing has
 * been recorded since (no period after it, or one with no transactions yet). The database
 * checks the same before it reopens anything.
 */
export function useUndoClose() {
    const { periods, activePeriod } = usePeriods()
    const last = periods
        .filter(p => p.status === 'closed')
        .sort((a, b) => b.start_date.localeCompare(a.start_date))[0] ?? null
    const { data: activeTxs } = usePeriodTransactions(activePeriod?.id)
    const [busy, setBusy] = useState(false)

    const available = !!last && (
        !activePeriod || (activePeriod.start_date >= last.start_date && activeTxs !== undefined && activeTxs.length === 0)
    )

    const undo = async () => {
        setBusy(true)
        await undoLastClose()
        setBusy(false)
    }

    return { last, available, busy, undo }
}
