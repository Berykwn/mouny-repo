import { useState } from 'react'
import { format } from 'date-fns'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Calendar } from '@/components/ui/calendar'
import { CalendarIcon } from 'lucide-react'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

import { payPeriodsService } from '@/services/pay-periods.service'
import { usePeriodStore } from '@/stores/period-store'
import { formatCurrencyInput, parseCurrencyInput, toISODate } from '@/lib/helpers'
import { toast } from 'sonner'
import { BusyLabel } from '@/components/busy-label'

interface OpenPeriodFormProps {
    onSuccess: () => void
}

const FIELD_LABEL = 'text-[13px] font-semibold text-muted-ink'
/** The app's field: 16px text on phones so iOS doesn't zoom in on focus. */
const FIELD = 'h-[52px] rounded-[14px] border-line bg-surface shadow-none px-4 text-[16px] md:text-[15px] text-ink placeholder:text-subtle-ink'

/**
 * Opening a period: the pay date is all it needs. The expected income is optional, for
 * months when pay is late, split, or varies (freelance); it only marks the next payday on
 * the cash-flow line, so pay itself is still added as income when it lands.
 */
export function OpenPeriodForm({ onSuccess }: OpenPeriodFormProps) {
    const [startDate, setStartDate] = useState<Date | undefined>(new Date())
    const [dateOpen, setDateOpen] = useState(false)
    const [salary, setSalary] = useState('')
    const [notes, setNotes] = useState('')
    const [loading, setLoading] = useState(false)

    const endOfToday = new Date()
    endOfToday.setHours(23, 59, 59, 999)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        // A future start makes every transaction date fall outside the period until then.
        if (toISODate(startDate) > toISODate()) {
            toast.error('Pay date cannot be in the future.')
            return
        }

        setLoading(true)

        const { error } = await payPeriodsService.openNew({
            start_date: toISODate(startDate),
            // Empty is fine: income that varies, or isn't known yet.
            salary_amount: salary ? parseCurrencyInput(salary) : 0,
            notes: notes || undefined,
        })

        setLoading(false)

        if (error) {
            toast.error(error)
            return
        }

        // Overview and Ledger move to the new period rather than staying on an old pick.
        usePeriodStore.getState().setSelectedPeriodId(null)
        toast.success('New period, fresh start.')
        onSuccess()
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4 pb-2">
            <div className="space-y-1.5">
                <Label id="open-pay-date-label" className={FIELD_LABEL}>Pay date</Label>

                <Popover open={dateOpen} onOpenChange={setDateOpen}>
                    <PopoverTrigger asChild>
                        <button
                            id="open-pay-date"
                            aria-labelledby="open-pay-date-label open-pay-date"
                            type="button"
                            disabled={loading}
                            className={cn(
                                'w-full flex items-center h-[52px] px-4 rounded-[14px] border border-line bg-surface text-left text-[15px] text-ink transition-colors hover:bg-surface-soft disabled:opacity-50 disabled:pointer-events-none',
                                !startDate && 'text-subtle-ink'
                            )}
                        >
                            <CalendarIcon aria-hidden="true" className="mr-2.5 h-4 w-4 text-subtle-ink" />
                            {startDate
                                ? format(startDate, 'dd MMM yyyy')
                                : 'Pick a date'}
                        </button>
                    </PopoverTrigger>

                    <PopoverContent className="w-auto p-0 rounded-[14px] border-line">
                        <Calendar
                            mode="single"
                            selected={startDate}
                            onSelect={(date) => {
                                setStartDate(date)
                                setDateOpen(false)
                            }}
                            disabled={(date) => date > endOfToday}
                        />
                    </PopoverContent>
                </Popover>

                <span className="text-[12px] text-subtle-ink">
                    Defaults to today if empty.
                </span>
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="period-income" className={FIELD_LABEL}>
                    Expected income{' '}
                    <span className="font-normal text-subtle-ink">(optional)</span>
                </Label>
                <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-subtle-ink">
                        Rp
                    </span>
                    <Input
                        id="period-income"
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={formatCurrencyInput(salary)}
                        onChange={(e) => setSalary(e.target.value.replace(/\D/g, ''))}
                        className={cn(FIELD, 'pl-11 tabular-nums')}
                        disabled={loading}
                    />
                </div>
                <span className="text-[12px] text-subtle-ink">
                    Leave it empty if your income varies. Add your pay as income when it lands.
                </span>
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="period-notes" className={FIELD_LABEL}>
                    Notes{' '}
                    <span className="font-normal text-subtle-ink">(optional)</span>
                </Label>
                <Input
                    id="period-notes"

                    placeholder="April salary, bonus, etc."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={loading}
                    className={FIELD}
                />
            </div>

            <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-[14px] text-[15px] font-semibold text-on-action bg-action hover:bg-action/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
                <BusyLabel busy={loading} className="mx-auto">Open period</BusyLabel>
            </button>
        </form>
    )
}
