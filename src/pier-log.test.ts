import { describe, expect, it } from 'vitest'
import { buildPierLogPdf } from './pier-pdf'
import {
  addJobNote,
  addJobPhoto,
  createPiers,
  deleteJobNote,
  deleteJobPhoto,
  formatNoteStamp,
  isPierDone,
  normalizeLog,
  photoCaption,
  photosAfterResize,
  pierTotals,
  progressLabel,
  resizePiers,
  updateJobNote,
  updateJobPhoto,
  type JobPhoto,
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
    expect(warning).toContain('Micropile 3 through 4')
    expect(warning).toContain('recorded depths or notes')
    expect(piers.map((pier) => pier.depthFt)).toEqual([10, null])
  })

  it('still warns when the removed rows are blank', () => {
    const { warning } = resizePiers(createPiers(5), 3)
    expect(warning).toBe('This removes Micropile 4 through 5.')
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

describe('job notes', () => {
  const at = new Date('2026-12-14T15:04:00.000Z')

  it('adds a note with the date and time and ignores blank text', () => {
    const added = addJobNote([], '  Water at 12 ft  ', 'n1', at)
    expect(added).toEqual([
      {
        id: 'n1',
        text: 'Water at 12 ft',
        createdAt: '2026-12-14T15:04:00.000Z',
        updatedAt: '2026-12-14T15:04:00.000Z',
      },
    ])
    expect(formatNoteStamp(added[0]!.createdAt)).toContain('3:04')
    expect(addJobNote(added, '   ', 'n2', at)).toBe(added)
  })

  it('edits the text and delete removes that note', () => {
    const notes = addJobNote([], 'First', 'n1', at)
    const edited = updateJobNote(notes, 'n1', 'Moved the cage', new Date('2026-12-14T16:00:00.000Z'))
    expect(edited[0]).toMatchObject({
      text: 'Moved the cage',
      createdAt: '2026-12-14T15:04:00.000Z',
      updatedAt: '2026-12-14T16:00:00.000Z',
    })
    expect(updateJobNote(edited, 'n1', '  ', at)[0]?.text).toBe('Moved the cage')
    expect(deleteJobNote(edited, 'n1')).toEqual([])
  })
})

describe('job photo metadata', () => {
  const photo = (patch: Partial<JobPhoto> = {}): JobPhoto => ({
    id: 'p1',
    caption: '',
    micropile: null,
    createdAt: '2026-12-14T15:04:00.000Z',
    ...patch,
  })

  it('stores a caption and a micropile link, then drops both', () => {
    const added = addJobPhoto([], photo())
    const linked = updateJobPhoto(added, 'p1', { caption: 'North face', micropile: 2 })
    expect(linked[0]).toMatchObject({ caption: 'North face', micropile: 2 })
    expect(photoCaption(linked[0]!)).toBe('North face · Micropile 2')
    expect(photoCaption(photo({ caption: 'Spoils' }))).toBe('Spoils')
    expect(deleteJobPhoto(linked, 'p1')).toEqual([])
  })

  it('clears a micropile link when that micropile is removed from the list', () => {
    const photos = [photo({ id: 'a', micropile: 2 }), photo({ id: 'b', micropile: 4, caption: 'Bit' })]
    const next = photosAfterResize(photos, 3)
    expect(next[0]?.micropile).toBe(2)
    expect(next[1]).toMatchObject({ micropile: null, caption: 'Bit' })
  })

  it('reads a v2.2 log that has no notes or photos', () => {
    const log = normalizeLog({
      id: 'job-1',
      jobName: 'River Road',
      address: '412 River Rd',
      date: '2026-12-14',
      crew: 'Lee',
      pierCount: 2,
      piers: [
        { number: 1, depthFt: 18, note: 'gravel' },
        { number: 2, depthFt: null, note: '' },
      ],
      markers: [{ pier: 1, x: 0.25, y: 0.5 }],
      updatedAt: '2026-12-14T15:00:00.000Z',
    })
    expect(log?.jobName).toBe('River Road')
    expect(log?.notes).toEqual([])
    expect(log?.photos).toEqual([])
    expect(log?.piers[0]).toMatchObject({ depthFt: 18, note: 'gravel' })
    expect(log?.markers).toEqual([{ pier: 1, x: 0.25, y: 0.5 }])
  })

  it('puts notes and photo captions on the report', () => {
    const log = normalizeLog({
      id: 'job-1',
      jobName: 'River Road',
      address: '',
      date: '2026-12-14',
      crew: '',
      pierCount: 1,
      piers: [{ number: 1, depthFt: 18, note: 'gravel' }],
      markers: [],
      notes: [
        {
          id: 'n1',
          text: 'Water at 12 ft',
          createdAt: '2026-12-14T15:04:00.000Z',
          updatedAt: '2026-12-14T15:04:00.000Z',
        },
      ],
      photos: [],
      updatedAt: '2026-12-14T15:04:00.000Z',
    })
    if (!log) throw new Error('log')
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const doc = buildPierLogPdf(log, {
      compress: false,
      photos: [{ dataUrl: png, caption: 'North face', micropile: 1 }],
    })
    const raw = doc.output()
    expect(raw).toContain('Micropile Log Report')
    expect(raw).toContain('BASEco Micropile Log')
    expect(raw).toContain('Water at 12 ft')
    expect(raw).toContain('North face')
    expect(raw).toContain('Micropile 1')
    expect(raw).toContain('v1.0')
  })
})
