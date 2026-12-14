import { wordmarkSvg } from './logo'
import { APP_DOCUMENT_TITLE, FOOTER } from './model'
import { buildPierLogPdf, renderMapWithMarkers, sharePierPdf } from './pier-pdf'
import {
  isPierDone,
  pierCsv,
  pierTotals,
  progressLabel,
  resizePiers,
  type PierLog,
  type PierMarker,
} from './pier-log'
import {
  copyMap,
  deleteLogRecord,
  deleteMap,
  loadLogs,
  loadMap,
  newLog,
  saveMap,
  upsertLog,
} from './pier-store'

let log: PierLog = newLog(crypto.randomUUID())
let mapUrl: string | null = null
let saveTimer = 0

export function mountPierLog(root: HTMLElement): void {
  const existing = loadLogs()[0]
  log = existing ? structuredClone(existing) : newLog(crypto.randomUUID())
  root.innerHTML = view()
  bind(root)
  void refreshMap()
  render()
}

function view(): string {
  return `
    <section class="card" id="pier-job">
      <h2>Job</h2>
      <label class="field" for="pier-job-name">Job name
        <input id="pier-job-name" type="text" autocomplete="off" />
      </label>
      <label class="field" for="pier-address">Address
        <input id="pier-address" type="text" autocomplete="off" />
      </label>
      <div class="grid-2">
        <label class="field" for="pier-date">Date
          <input id="pier-date" type="date" />
        </label>
        <label class="field" for="pier-crew">Crew / foreman
          <input id="pier-crew" type="text" autocomplete="off" />
        </label>
      </div>
      <label class="field" for="pier-count">Number of piers
        <input id="pier-count" type="number" inputmode="numeric" min="1" step="1" />
      </label>
      <p class="total-ft" id="pier-progress"></p>
      <p class="banner banner-warn" id="pier-warning" hidden></p>
    </section>
    <section class="card" id="pier-list">
      <h2>Piers</h2>
      <div id="pier-rows"></div>
    </section>
    <section class="card" id="pier-map">
      <h2>Site map</h2>
      <label class="btn" for="map-file">Add site photo</label>
      <input id="map-file" type="file" accept="image/*" hidden />
      <p class="note">Use the camera or photo library. Tap the picture to place P1, P2, and the rest. Drag a marker to move it.</p>
      <div class="map-stage" id="map-stage" hidden>
        <img id="map-img" alt="Site map" />
        <div id="map-markers"></div>
      </div>
    </section>
    <section class="card" id="pier-saved">
      <h2>Saved logs</h2>
      <div class="actions">
        <button type="button" class="btn btn-primary" id="pier-new">New log</button>
        <button type="button" class="btn" id="pier-pdf">Pier Log Report</button>
        <button type="button" class="btn" id="pier-csv">Export CSV</button>
      </div>
      <div id="pier-log-list"></div>
    </section>
  `
}

function bind(root: HTMLElement): void {
  root.addEventListener('input', (event) => {
    const target = event.target
    if (!(target instanceof HTMLInputElement)) return
    if (target.id === 'pier-count') return
    readHeader()
    if (target.classList.contains('pier-depth') || target.classList.contains('pier-note')) readRow(target)
    renderProgress()
    scheduleSave()
  })
  root.querySelector('#pier-count')?.addEventListener('change', () => onCountChange())
  root.querySelector('#map-file')?.addEventListener('change', () => {
    const input = root.querySelector<HTMLInputElement>('#map-file')
    const file = input?.files?.[0]
    if (file) void onPhoto(file)
    if (input) input.value = ''
  })
  root.querySelector('#map-stage')?.addEventListener('click', (event) => onMapClick(event))
  root.querySelector('#pier-new')?.addEventListener('click', () => void onNew())
  root.querySelector('#pier-pdf')?.addEventListener('click', () => void onPdf())
  root.querySelector('#pier-csv')?.addEventListener('click', () => onCsv())
  root.querySelector('#pier-rows')?.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.pier-row')
    row?.querySelector<HTMLInputElement>('.pier-depth')?.focus()
  })
  root.querySelector('#pier-rows')?.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent) || event.key !== 'Enter') return
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.classList.contains('pier-depth')) return
    event.preventDefault()
    const row = input.closest<HTMLElement>('.pier-row')
    const next = row?.nextElementSibling?.querySelector<HTMLInputElement>('.pier-depth')
    next?.focus()
  })
}

function readHeader(): void {
  log.jobName = value('pier-job-name')
  log.address = value('pier-address')
  log.date = value('pier-date')
  log.crew = value('pier-crew')
}

function value(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? ''
}

function readRow(input: HTMLInputElement): void {
  const row = input.closest<HTMLElement>('.pier-row')
  const number = Number(row?.dataset.pier)
  const pier = log.piers.find((item) => item.number === number)
  if (!pier || !row) return
  const depth = row.querySelector<HTMLInputElement>('.pier-depth')?.value.trim() ?? ''
  const note = row.querySelector<HTMLInputElement>('.pier-note')?.value ?? ''
  pier.note = note
  if (depth === '') pier.depthFt = null
  else {
    const parsed = Number(depth)
    pier.depthFt = Number.isFinite(parsed) && parsed >= 0 ? parsed : pier.depthFt
  }
  const status = row.querySelector('.pier-status')
  if (status) status.textContent = isPierDone(pier) ? 'Done' : 'Open'
}

function onCountChange(): void {
  const input = document.getElementById('pier-count') as HTMLInputElement
  const next = Math.max(1, Math.floor(Number(input.value) || 1))
  const resized = resizePiers(log.piers, next)
  if (resized.warning && !confirm(resized.warning)) {
    input.value = String(log.pierCount)
    return
  }
  log.pierCount = next
  log.piers = resized.piers
  log.markers = log.markers.filter((marker) => marker.pier <= next)
  renderRows()
  renderMarkers()
  renderProgress()
  scheduleSave()
}

async function onPhoto(file: File): Promise<void> {
  const blob = await compressImage(file)
  await saveMap(log.id, blob)
  await refreshMap()
  scheduleSave()
}

async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const maxEdge = 1200
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72))
  return blob ?? file
}

async function refreshMap(): Promise<void> {
  if (mapUrl) URL.revokeObjectURL(mapUrl)
  const blob = await loadMap(log.id)
  const stage = document.getElementById('map-stage')
  const img = document.getElementById('map-img') as HTMLImageElement | null
  if (!stage || !img) return
  if (!blob) {
    mapUrl = null
    stage.hidden = true
    img.removeAttribute('src')
    return
  }
  mapUrl = URL.createObjectURL(blob)
  img.src = mapUrl
  stage.hidden = false
  renderMarkers()
}

function onMapClick(event: Event): void {
  const target = event.target as HTMLElement
  if (target.closest('.pier-marker')) return
  const stage = document.getElementById('map-stage')
  if (!stage || !(event instanceof MouseEvent)) return
  const rect = stage.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width
  const y = (event.clientY - rect.top) / rect.height
  const used = new Set(log.markers.map((marker) => marker.pier))
  const next = log.piers.find((pier) => !used.has(pier.number))
  if (!next) return
  log.markers.push({ pier: next.number, x: clamp01(x), y: clamp01(y) })
  renderMarkers()
  scheduleSave()
}

function renderMarkers(): void {
  const host = document.getElementById('map-markers')
  if (!host) return
  host.replaceChildren()
  for (const marker of log.markers) {
    const node = document.createElement('div')
    node.className = 'pier-marker'
    node.style.left = `${marker.x * 100}%`
    node.style.top = `${marker.y * 100}%`
    node.dataset.pier = String(marker.pier)
    const label = document.createElement('span')
    label.textContent = `P${marker.pier}`
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'marker-remove'
    remove.textContent = 'Remove'
    remove.addEventListener('click', (event) => {
      event.stopPropagation()
      log.markers = log.markers.filter((item) => item.pier !== marker.pier)
      renderMarkers()
      scheduleSave()
    })
    node.append(label, remove)
    node.addEventListener('pointerdown', (event) => startDrag(event, marker))
    host.append(node)
  }
}

function startDrag(event: PointerEvent, marker: PierMarker): void {
  if ((event.target as HTMLElement).closest('.marker-remove')) return
  const stage = document.getElementById('map-stage')
  if (!stage) return
  const move = (ev: PointerEvent) => {
    const rect = stage.getBoundingClientRect()
    marker.x = clamp01((ev.clientX - rect.left) / rect.width)
    marker.y = clamp01((ev.clientY - rect.top) / rect.height)
    const node = document.querySelector<HTMLElement>(`.pier-marker[data-pier="${marker.pier}"]`)
    if (node) {
      node.style.left = `${marker.x * 100}%`
      node.style.top = `${marker.y * 100}%`
    }
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    scheduleSave()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function render(): void {
  setValue('pier-job-name', log.jobName)
  setValue('pier-address', log.address)
  setValue('pier-date', log.date)
  setValue('pier-crew', log.crew)
  setValue('pier-count', String(log.pierCount))
  renderRows()
  renderProgress()
  renderLogList()
  renderMarkers()
}

function setValue(id: string, valueText: string): void {
  const el = document.getElementById(id) as HTMLInputElement | null
  if (el && el.value !== valueText) el.value = valueText
}

function renderRows(): void {
  const host = document.getElementById('pier-rows')
  if (!host) return
  host.replaceChildren()
  for (const pier of log.piers) {
    const row = document.createElement('div')
    row.className = 'pier-row'
    row.dataset.pier = String(pier.number)
    const name = document.createElement('div')
    name.className = 'pier-name'
    name.textContent = `Pier ${pier.number}`
    const depth = document.createElement('input')
    depth.className = 'pier-depth'
    depth.type = 'number'
    depth.inputMode = 'decimal'
    depth.min = '0'
    depth.step = '0.1'
    depth.placeholder = 'ft'
    depth.setAttribute('aria-label', `Pier ${pier.number} depth in feet`)
    if (pier.depthFt !== null) depth.value = String(pier.depthFt)
    const status = document.createElement('div')
    status.className = 'pier-status'
    status.textContent = isPierDone(pier) ? 'Done' : 'Open'
    const note = document.createElement('input')
    note.className = 'pier-note'
    note.type = 'text'
    note.placeholder = 'Note'
    note.value = pier.note
    note.setAttribute('aria-label', `Pier ${pier.number} note`)
    row.append(name, depth, status, note)
    host.append(row)
  }
}

function renderProgress(): void {
  const totals = pierTotals(log.piers)
  const host = document.getElementById('pier-progress')
  if (!host) return
  const avg = totals.average === null ? '—' : format1(totals.average)
  const min = totals.min === null ? '—' : format1(totals.min)
  const max = totals.max === null ? '—' : format1(totals.max)
  host.textContent = `${progressLabel(totals)} · ${format1(totals.totalFt)} ft · avg ${avg} · min ${min} · max ${max}`
}

function format1(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function renderLogList(): void {
  const host = document.getElementById('pier-log-list')
  if (!host) return
  host.replaceChildren()
  for (const item of loadLogs()) {
    const row = document.createElement('div')
    row.className = 'log-row'
    const title = document.createElement('strong')
    title.textContent = item.jobName || 'Untitled job'
    const meta = document.createElement('div')
    meta.textContent = `${item.date} · ${progressLabel(pierTotals(item.piers))}`
    const actions = document.createElement('div')
    actions.className = 'actions'
    actions.append(
      textButton('Open', () => void openLog(item.id)),
      textButton('Duplicate', () => void duplicateLog(item.id)),
      textButton('Delete', () => void removeLog(item.id), 'btn-danger'),
    )
    row.append(title, meta, actions)
    host.append(row)
  }
}

function textButton(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `btn ${className}`.trim()
  button.textContent = label
  button.addEventListener('click', onClick)
  return button
}

function scheduleSave(): void {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    try {
      upsertLog(log)
      renderLogList()
    } catch {
      const warning = document.getElementById('pier-warning')
      if (warning) {
        warning.hidden = false
        warning.textContent = 'This phone blocked saving.'
      }
    }
  }, 400)
}

async function openLog(id: string): Promise<void> {
  const found = loadLogs().find((item) => item.id === id)
  if (!found) return
  log = structuredClone(found)
  await refreshMap()
  render()
}

async function duplicateLog(id: string): Promise<void> {
  const found = loadLogs().find((item) => item.id === id)
  if (!found) return
  const copyId = crypto.randomUUID()
  const copy: PierLog = {
    ...structuredClone(found),
    id: copyId,
    jobName: found.jobName ? `${found.jobName} copy` : 'Copy',
    updatedAt: new Date().toISOString(),
  }
  await copyMap(id, copyId)
  upsertLog(copy)
  log = copy
  await refreshMap()
  render()
}

async function removeLog(id: string): Promise<void> {
  const found = loadLogs().find((item) => item.id === id)
  if (!found) return
  if (!confirm(`Delete ${found.jobName || 'this log'}?`)) return
  deleteLogRecord(id)
  await deleteMap(id)
  if (log.id === id) {
    log = newLog(crypto.randomUUID())
    await refreshMap()
  }
  render()
}

async function onNew(): Promise<void> {
  upsertLog(log)
  log = newLog(crypto.randomUUID())
  await refreshMap()
  render()
}

function onCsv(): void {
  const blob = new Blob([pierCsv(log.piers)], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileSlug(log.jobName)}-piers.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

async function onPdf(): Promise<void> {
  upsertLog(log)
  const logo = await loadLogo()
  const mapBlob = await loadMap(log.id)
  const mapDataUrl = mapBlob ? await renderMapWithMarkers(mapBlob, log.markers) : undefined
  fillPreview(mapDataUrl)
  const doc = buildPierLogPdf(log, { logoDataUrl: logo, mapDataUrl })
  document.getElementById('pdf-preview')?.removeAttribute('hidden')
  document.body.classList.add('pdf-open')
  window.scrollTo({ top: 0 })
  await sharePierPdf(doc, `${fileSlug(log.jobName)}-pier-log.pdf`)
}

function fillPreview(mapDataUrl: string | undefined): void {
  const sheet = document.getElementById('sheet')
  if (!sheet) return
  const totals = pierTotals(log.piers)
  sheet.replaceChildren()
  sheet.insertAdjacentHTML('afterbegin', wordmarkSvg())
  sheet.append(para('doc-kicker', 'Pier Log Report'))
  sheet.append(para('sheet-meta', APP_DOCUMENT_TITLE))
  sheet.append(heading(log.jobName || 'Untitled job'))
  sheet.append(para('sheet-meta', [log.address, log.date, log.crew].filter(Boolean).join(' · ') || log.date))
  if (mapDataUrl) {
    const img = document.createElement('img')
    img.src = mapDataUrl
    img.alt = 'Site map with pier markers'
    img.className = 'sheet-map'
    sheet.append(img)
  }
  const table = document.createElement('table')
  table.className = 'pier-table'
  const head = document.createElement('tr')
  for (const label of ['Pier #', 'Depth ft', 'Note']) {
    const th = document.createElement('th')
    th.textContent = label
    head.append(th)
  }
  table.append(head)
  for (const pier of log.piers) {
    const tr = document.createElement('tr')
    for (const cell of [String(pier.number), pier.depthFt === null ? '—' : String(pier.depthFt), pier.note || '—']) {
      const td = document.createElement('td')
      td.textContent = cell
      tr.append(td)
    }
    table.append(tr)
  }
  sheet.append(table)
  const avg = totals.average === null ? '—' : format1(totals.average)
  sheet.append(
    para(
      'total-ft',
      `${progressLabel(totals)} · ${format1(totals.totalFt)} ft · avg ${avg} · min ${totals.min ?? '—'} · max ${totals.max ?? '—'}`,
    ),
  )
  sheet.append(para('sheet-foot', FOOTER))
}

function para(className: string, text: string): HTMLParagraphElement {
  const node = document.createElement('p')
  node.className = className
  node.textContent = text
  return node
}

function heading(text: string): HTMLElement {
  const node = document.createElement('h2')
  node.textContent = text
  return node
}

async function loadLogo(): Promise<string | undefined> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}logo.png`)
    const blob = await response.blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  } catch {
    return undefined
  }
}

function fileSlug(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return slug || 'pier-log'
}
