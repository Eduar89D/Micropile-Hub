import { createPiers, type PierLog } from './pier-log'

const KEY = 'baseco.micropileHub.pierLogs.v1'
const DB_NAME = 'baseco-pier-logs'
const STORE = 'maps'

export function todayISO(): string {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function newLog(id: string, pierCount = 1): PierLog {
  const count = Math.max(1, Math.floor(pierCount))
  return {
    id,
    jobName: '',
    address: '',
    date: todayISO(),
    crew: '',
    pierCount: count,
    piers: createPiers(count),
    markers: [],
    updatedAt: new Date().toISOString(),
  }
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

export function loadLogs(): PierLog[] {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is PierLog => typeof item === 'object' && item !== null && typeof (item as PierLog).id === 'string')
  } catch {
    return []
  }
}

export function saveLogs(logs: PierLog[]): void {
  const store = storage()
  if (!store) throw new Error('This phone blocked local storage.')
  store.setItem(KEY, JSON.stringify(logs))
}

export function upsertLog(log: PierLog): PierLog[] {
  const next = [{ ...log, updatedAt: new Date().toISOString() }, ...loadLogs().filter((item) => item.id !== log.id)]
  saveLogs(next)
  return next
}

export function deleteLogRecord(id: string): PierLog[] {
  const next = loadLogs().filter((item) => item.id !== id)
  saveLogs(next)
  return next
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, mode)
    const result = await new Promise<T>((resolve, reject) => {
      const request = run(tx.objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return result
  } finally {
    db.close()
  }
}

export function saveMap(id: string, blob: Blob): Promise<void> {
  return withStore('readwrite', (store) => store.put(blob, id)).then(() => undefined)
}

export function loadMap(id: string): Promise<Blob | null> {
  return withStore<Blob | undefined>('readonly', (store) => store.get(id)).then((value) => value ?? null)
}

export function deleteMap(id: string): Promise<void> {
  return withStore('readwrite', (store) => store.delete(id)).then(() => undefined)
}

export async function copyMap(fromId: string, toId: string): Promise<void> {
  const blob = await loadMap(fromId)
  if (blob) await saveMap(toId, blob)
}
