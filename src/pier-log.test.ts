import { describe, expect, it } from 'vitest'
import {
  createPiers,
  isPierDone,
  pierTotals,
  progressLabel,
  resizePiers,
  type PierEntry,
} from './pier-log'

function withDepth(piers: PierEntry[], depths: Array<number | null>): PierEntry[] {
  return piers.map((pier, index) => ({ ...pier, depthFt: depths[index] ?? null }))
}

describe('pier list', () => {
  it('builds Pier 1 through N', () => {
    const piers = createPiers(36)
    expect(piers).toHaveLength(36)
    expect(piers[0]).toEqual({ number: 1, depthFt: null, note: '' })
    expect(piers[35]?.number).toBe(36)
    expect(piers.every((pier) => !isPierDone(pier))).toBe(true)
  })

  it('keeps existing rows when the count increases', () => {
    const start = withDepth(createPiers(2), [12, 18])
    start[1]!.note = 'wet'
    const { piers, warning } = resizePiers(start, 4)
    expect(warning).toBeNull()
    expect(piers).toHaveLength(4)
    expect(piers[0]?.depthFt).toBe(12)
    expect(piers[1]).toMatchObject({ depthFt: 18, note: 'wet' })
    expect(piers[2]).toEqual({ number: 3, depthFt: null, note: '' })
    expect(piers[3]?.number).toBe(4)
  })

  it('warns when a smaller count would drop recorded rows', () => {
    const start = withDepth(createPiers(4), [10, null, 22, null])
    start[3]!.note = 'hold'
    const { piers, warning } = resizePiers(start, 2)
    expect(warning).toContain('Pier 3 through 4')
    expect(warning).toContain('recorded depths or notes')
    expect(piers.map((pier) => pier.depthFt)).toEqual([10, null])
  })

  it('still warns when the removed rows are blank', () => {
    const { warning } = resizePiers(createPiers(5), 3)
    expect(warning).toBe('This removes Pier 4 through 5.')
  })
})

describe('pier totals', () => {
  it('counts progress, total feet, average, min, and max from entered depths only', () => {
    const piers = withDepth(createPiers(4), [10, null, 30, 20])
    const totals = pierTotals(piers)
    expect(totals.installed).toBe(3)
    expect(totals.total).toBe(4)
    expect(progressLabel(totals)).toBe('3 of 4 installed')
    expect(totals.totalFt).toBe(60)
    expect(totals.average).toBe(20)
    expect(totals.min).toBe(10)
    expect(totals.max).toBe(30)
  })

  it('leaves average, min, and max empty when nothing is installed', () => {
    const totals = pierTotals(createPiers(3))
    expect(totals.installed).toBe(0)
    expect(totals.totalFt).toBe(0)
    expect(totals.average).toBeNull()
    expect(totals.min).toBeNull()
    expect(totals.max).toBeNull()
    expect(progressLabel(totals)).toBe('0 of 3 installed')
  })
})
