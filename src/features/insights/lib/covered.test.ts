import { describe, expect, it } from 'vitest'
import { tx } from '@/test/fixtures'
import { coveredSummary } from './covered'

describe('coveredSummary', () => {
    it('adds up what others paid, biggest first, apart from what you paid', () => {
        const half = tx({ amount: 50_000, covered_amount: 50_000 })
        const gift = tx({ amount: 0, covered_amount: 80_000 })
        const s = coveredSummary([
            tx({ amount: 30_000 }),
            half,
            gift,
            tx({ type: 'income', amount: 1_000_000 }),
        ])
        expect(s.covered).toBe(130_000)
        expect(s.paidAlongside).toBe(50_000)
        expect(s.entries.map(t => t.id)).toEqual([gift.id, half.id])
    })

    it('is empty when nobody covered anything, or the column is missing', () => {
        const old = tx({ amount: 20_000 }) as Partial<ReturnType<typeof tx>>
        delete old.covered_amount
        expect(coveredSummary([tx(), old as ReturnType<typeof tx>])).toEqual({ covered: 0, paidAlongside: 0, entries: [] })
    })
})
