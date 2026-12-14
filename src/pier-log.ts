export interface PierEntry {
  number: number
  depthFt: number | null
  note: string
}

export interface PierMarker {
  pier: number
  x: number
  y: number
}

export interface PierLog {
  id: string
  jobName: string
  address: string
  date: string
  crew: string
  pierCount: number
  piers: PierEntry[]
  markers: PierMarker[]
  updatedAt: string
}

export interface PierTotals {
  installed: number
  total: number
  totalFt: number
  average: number | null
  min: number | null
  max: number | null
}

export function createPiers(count: number): PierEntry[] {
  const n = Math.max(0, Math.floor(count))
  return Array.from({ length: n }, (_, index) => ({
    number: index + 1,
    depthFt: null,
    note: '',
  }))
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
  return isPierDone(pier) || pier.note.trim() !== ''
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
      piers.push({ number: piers.length + 1, depthFt: null, note: '' })
    }
    return { piers, warning: null }
  }
  const dropped = existing.slice(n)
  const lost = dropped.some(hasRecord)
  const last = existing.length
  const warning = lost
    ? `This removes Pier ${n + 1} through ${last}, including recorded depths or notes.`
    : `This removes Pier ${n + 1} through ${last}.`
  return {
    piers: existing.slice(0, n).map((pier, index) => ({ ...pier, number: index + 1 })),
    warning,
  }
}

export function pierCsv(piers: PierEntry[]): string {
  const rows = ['Pier,Depth ft,Note']
  for (const pier of piers) {
    const depth = pier.depthFt === null ? '' : String(pier.depthFt)
    const note = `"${pier.note.replaceAll('"', '""')}"`
    rows.push(`${pier.number},${depth},${note}`)
  }
  return rows.join('\n')
}
