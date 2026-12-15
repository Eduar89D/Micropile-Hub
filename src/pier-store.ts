import { createPiers, DEFAULT_BAR_TYPE, normalizeLog, type PierLog } from './pier-log'

const KEY = 'baseco.micropileHub.pierLogs.v1'
const DB_NAME = 'baseco-pier-logs'
const MAPS = 'maps'
const PHOTOS = 'photos'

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
    startDate: todayISO(),
    endDate: '',
    barType: DEFAULT_BAR_TYPE,
    crew: '',
    pierCount: count,
    piers: createPiers(count),
    markers: [],
    notes: [],
    photos: [],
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
    return parsed.flatMap((item) => {
      const log = normalizeLog(item)
      return log ? [log] : []
    })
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
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(MAPS)) db.createObjectStore(MAPS)
      if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    const tx = db.transaction(storeName, mode)
    const result = await new Promise<T>((resolve, reject) => {
      const request = run(tx.objectStore(storeName))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    return result
  } finally {
    db.close()
  }
}

function photoKey(logId: string, photoId: string): string {
  return `${logId}/${photoId}`
}

export function saveMap(id: string, blob: Blob): Promise<void> {
  return withStore(MAPS, 'readwrite', (store) => store.put(blob, id)).then(() => undefined)
}

export function loadMap(id: string): Promise<Blob | null> {
  return withStore<Blob | undefined>(MAPS, 'readonly', (store) => store.get(id)).then((value) => value ?? null)
}

export function deleteMap(id: string): Promise<void> {
  return withStore(MAPS, 'readwrite', (store) => store.delete(id)).then(() => undefined)
}

export async function copyMap(fromId: string, toId: string): Promise<void> {
  const blob = await loadMap(fromId)
  if (blob) await saveMap(toId, blob)
}

export function savePhoto(logId: string, photoId: string, blob: Blob): Promise<void> {
  return withStore(PHOTOS, 'readwrite', (store) => store.put(blob, photoKey(logId, photoId))).then(() => undefined)
}

export function loadPhoto(logId: string, photoId: string): Promise<Blob | null> {
  return withStore<Blob | undefined>(PHOTOS, 'readonly', (store) => store.get(photoKey(logId, photoId))).then(
    (value) => value ?? null,
  )
}

export function deletePhotoBlob(logId: string, photoId: string): Promise<void> {
  return withStore(PHOTOS, 'readwrite', (store) => store.delete(photoKey(logId, photoId))).then(() => undefined)
}

export async function deleteLogPhotos(logId: string): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(PHOTOS, 'readwrite')
    const store = tx.objectStore(PHOTOS)
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = store.getAllKeys()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const prefix = `${logId}/`
    for (const key of keys) {
      if (typeof key === 'string' && key.startsWith(prefix)) store.delete(key)
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function copyLogPhotos(fromId: string, toId: string, photoIds: string[]): Promise<void> {
  for (const photoId of photoIds) {
    const blob = await loadPhoto(fromId, photoId)
    if (blob) await savePhoto(toId, photoId, blob)
  }
}
