export interface PierEntry {
  number: number
  specifications: string
  mudDensity: string
  hammeringDepthFt: number | null
  /** Final depth in feet. Older logs stored this as the only depth. */
  depthFt: number | null
  note: string
}

export interface PierMarker {
  pier: number
  x: number
  y: number
}

export interface JobNote {
  id: string
  text: string
  createdAt: string
  updatedAt: string
}

export interface JobPhoto {
  id: string
  caption: string
  micropile: number | null
  createdAt: string
}

export interface PierLog {
  id: string
  jobName: string
  address: string
  /** Kept equal to startDate so older screens and saved lists still have a date. */
  date: string
  startDate: string
  endDate: string
  /** One bar name for the whole job. The paper form repeats it on every micropile. */
  barType: string
  crew: string
  pierCount: number
  piers: PierEntry[]
  markers: PierMarker[]
  notes: JobNote[]
  photos: JobPhoto[]
  updatedAt: string
}

export const LOG_APP_NAME = 'BASEco Micropile Log'
export const LOG_SHORT_NAME = 'Micropile Log'
export const LOG_VERSION = '1.1'
export const DEFAULT_BAR_TYPE = 'T40'
export const LOG_FOOTER = `v${LOG_VERSION} — developed by ED`
export const LOG_REPORT_TITLE = 'Micropile Log Report'

export interface PierTotals {
  installed: number
  total: number
  totalFt: number
  average: number | null
  min: number | null
  max: number | null
}

export function blankPier(number: number): PierEntry {
  return {
    number,
    specifications: '',
    mudDensity: '',
    hammeringDepthFt: null,
    depthFt: null,
    note: '',
  }
}

export function createPiers(count: number): PierEntry[] {
  const n = Math.max(0, Math.floor(count))
  return Array.from({ length: n }, (_, index) => blankPier(index + 1))
}

export function micropileBlocks(piers: PierEntry[], size = 10): PierEntry[][] {
  const blocks: PierEntry[][] = []
  for (let index = 0; index < piers.length; index += size) blocks.push(piers.slice(index, index + size))
  return blocks
}

export interface MpTable {
  headers: string[]
  rows: Array<{ label: string; cells: string[] }>
}

export function micropileTable(block: PierEntry[], barType: string): MpTable {
  const text = (value: string) => (value.trim() === '' ? '—' : value.trim())
  const feet = (value: number | null) => (value === null || !Number.isFinite(value) ? '—' : String(value))
  const bar = barType.trim() || DEFAULT_BAR_TYPE
  return {
    headers: block.map((pier) => `MP ${pier.number}`),
    rows: [
      { label: 'Specifications', cells: block.map((pier) => text(pier.specifications)) },
      { label: 'Bar Type', cells: block.map(() => bar) },
      { label: 'Mud Density', cells: block.map((pier) => text(pier.mudDensity)) },
      { label: 'Hammering Depth', cells: block.map((pier) => feet(pier.hammeringDepthFt)) },
      { label: 'Final Depth', cells: block.map((pier) => feet(pier.depthFt)) },
    ],
  }
}

export function recordedDepths(piers: PierEntry[]): number[] {
  return piers
    .map((pier) => pier.depthFt)
    .filter((depth): depth is number => depth !== null && Number.isFinite(depth))
}

export function pierTotals(piers: PierEntry[]): PierTotals {
  const depths = recordedDepths(piers)
  const totalFt = depths.reduce((sum, depth) => sum + depth, 0)
  return {
    installed: depths.length,
    total: piers.length,
    totalFt,
    average: depths.length > 0 ? totalFt / depths.length : null,
    min: depths.length > 0 ? Math.min(...depths) : null,
    max: depths.length > 0 ? Math.max(...depths) : null,
  }
}

export function progressLabel(totals: PierTotals): string {
  return `${totals.installed} of ${totals.total} installed`
}

export function isPierDone(pier: PierEntry): boolean {
  return pier.depthFt !== null && Number.isFinite(pier.depthFt)
}

function hasRecord(pier: PierEntry): boolean {
  return (
    isPierDone(pier) ||
    pier.note.trim() !== '' ||
    pier.specifications.trim() !== '' ||
    pier.mudDensity.trim() !== '' ||
    pier.hammeringDepthFt !== null
  )
}

export function resizePiers(
  existing: PierEntry[],
  nextCount: number,
): { piers: PierEntry[]; warning: string | null } {
  const n = Math.max(0, Math.floor(nextCount))
  if (n === existing.length) {
    return { piers: existing.map((pier, index) => ({ ...pier, number: index + 1 })), warning: null }
  }
  if (n > existing.length) {
    const piers = existing.map((pier, index) => ({ ...pier, number: index + 1 }))
    while (piers.length < n) {
      piers.push(blankPier(piers.length + 1))
    }
    return { piers, warning: null }
  }
  const dropped = existing.slice(n)
  const lost = dropped.some(hasRecord)
  const last = existing.length
  const warning = lost
    ? `This removes Micropile ${n + 1} through ${last}, including recorded depths or notes.`
    : `This removes Micropile ${n + 1} through ${last}.`
  return {
    piers: existing.slice(0, n).map((pier, index) => ({ ...pier, number: index + 1 })),
    warning,
  }
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`
}

export function pierCsv(piers: PierEntry[], barType: string): string {
  const rows = ['Micropile,Specifications,Bar Type,Mud Density,Hammering Depth ft,Final Depth ft,Note']
  const bar = barType.trim() || DEFAULT_BAR_TYPE
  for (const pier of piers) {
    const hammer = pier.hammeringDepthFt === null ? '' : String(pier.hammeringDepthFt)
    const depth = pier.depthFt === null ? '' : String(pier.depthFt)
    rows.push(
      [
        String(pier.number),
        csvCell(pier.specifications),
        csvCell(bar),
        csvCell(pier.mudDensity),
        hammer,
        depth,
        csvCell(pier.note),
      ].join(','),
    )
  }
  return rows.join('\n')
}

export function addJobNote(notes: JobNote[], text: string, id: string, now: Date): JobNote[] {
  const trimmed = text.trim()
  if (!trimmed) return notes
  const stamp = now.toISOString()
  return [...notes, { id, text: trimmed, createdAt: stamp, updatedAt: stamp }]
}

export function updateJobNote(notes: JobNote[], id: string, text: string, now: Date): JobNote[] {
  const trimmed = text.trim()
  if (!trimmed) return notes
  const stamp = now.toISOString()
  return notes.map((note) => (note.id === id ? { ...note, text: trimmed, updatedAt: stamp } : note))
}

export function deleteJobNote(notes: JobNote[], id: string): JobNote[] {
  return notes.filter((note) => note.id !== id)
}

export function formatNoteStamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

export function addJobPhoto(photos: JobPhoto[], photo: JobPhoto): JobPhoto[] {
  return [...photos, photo]
}

export function updateJobPhoto(
  photos: JobPhoto[],
  id: string,
  patch: { caption?: string; micropile?: number | null },
): JobPhoto[] {
  return photos.map((photo) => {
    if (photo.id !== id) return photo
    const next = { ...photo }
    if (patch.caption !== undefined) next.caption = patch.caption
    if (patch.micropile !== undefined) next.micropile = patch.micropile
    return next
  })
}

export function deleteJobPhoto(photos: JobPhoto[], id: string): JobPhoto[] {
  return photos.filter((photo) => photo.id !== id)
}

export function photosAfterResize(photos: JobPhoto[], nextCount: number): JobPhoto[] {
  return photos.map((photo) =>
    photo.micropile !== null && photo.micropile > nextCount ? { ...photo, micropile: null } : photo,
  )
}

export function photoCaption(photo: Pick<JobPhoto, 'caption' | 'micropile'>): string {
  const caption = photo.caption.trim()
  const link = photo.micropile === null ? '' : `Micropile ${photo.micropile}`
  if (caption && link) return `${caption} · ${link}`
  return caption || link || 'Photo'
}

export function normalizeLog(value: unknown): PierLog | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<PierLog>
  if (typeof raw.id !== 'string' || raw.id.trim() === '') return null
  const piers = Array.isArray(raw.piers)
    ? raw.piers.flatMap((item, index) => {
        const pier = normalizePier(item, index)
        return pier ? [pier] : []
      })
    : []
  const pierCount = Math.max(
    1,
    typeof raw.pierCount === 'number' && Number.isFinite(raw.pierCount) ? Math.floor(raw.pierCount) : piers.length || 1,
  )
  const filled = piers.length > 0 ? piers : createPiers(pierCount)
  return {
    id: raw.id,
    jobName: typeof raw.jobName === 'string' ? raw.jobName : '',
    address: typeof raw.address === 'string' ? raw.address : '',
    date: startDateOf(raw),
    startDate: startDateOf(raw),
    endDate: typeof raw.endDate === 'string' ? raw.endDate : '',
    barType: typeof raw.barType === 'string' && raw.barType.trim() !== '' ? raw.barType.trim() : DEFAULT_BAR_TYPE,
    crew: typeof raw.crew === 'string' ? raw.crew : '',
    pierCount: Math.max(pierCount, filled.length),
    piers: filled,
    markers: Array.isArray(raw.markers) ? raw.markers.flatMap((item) => {
      const marker = normalizeMarker(item)
      return marker ? [marker] : []
    }) : [],
    notes: Array.isArray(raw.notes) ? raw.notes.flatMap((item) => {
      const note = normalizeNote(item)
      return note ? [note] : []
    }) : [],
    photos: Array.isArray(raw.photos) ? raw.photos.flatMap((item) => {
      const photo = normalizePhoto(item)
      return photo ? [photo] : []
    }) : [],
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
  }
}

function startDateOf(raw: Partial<PierLog>): string {
  if (typeof raw.startDate === 'string' && raw.startDate.trim() !== '') return raw.startDate
  return typeof raw.date === 'string' ? raw.date : ''
}

function optionalFeet(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function normalizePier(value: unknown, index: number): PierEntry | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<PierEntry>
  const number = typeof raw.number === 'number' && Number.isFinite(raw.number) ? raw.number : index + 1
  const mud = raw.mudDensity
  return {
    number,
    specifications: typeof raw.specifications === 'string' ? raw.specifications : '',
    mudDensity: typeof mud === 'string' ? mud : typeof mud === 'number' && Number.isFinite(mud) ? String(mud) : '',
    hammeringDepthFt: optionalFeet(raw.hammeringDepthFt),
    depthFt: optionalFeet(raw.depthFt),
    note: typeof raw.note === 'string' ? raw.note : '',
  }
}

function normalizeMarker(value: unknown): PierMarker | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<PierMarker>
  if (typeof raw.pier !== 'number' || typeof raw.x !== 'number' || typeof raw.y !== 'number') return null
  if (!Number.isFinite(raw.pier) || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return null
  return { pier: raw.pier, x: raw.x, y: raw.y }
}

function normalizeNote(value: unknown): JobNote | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<JobNote>
  if (typeof raw.id !== 'string' || typeof raw.text !== 'string') return null
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : ''
  return {
    id: raw.id,
    text: raw.text,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt,
  }
}

function normalizePhoto(value: unknown): JobPhoto | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<JobPhoto>
  if (typeof raw.id !== 'string') return null
  const micropile = typeof raw.micropile === 'number' && Number.isFinite(raw.micropile) ? raw.micropile : null
  return {
    id: raw.id,
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    micropile,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  }
}
