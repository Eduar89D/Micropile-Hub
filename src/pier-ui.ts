import { wordmarkSvg } from './logo'
import { buildPierLogPdf, renderMapWithMarkers, sharePierPdf, type LogPhotoImage } from './pier-pdf'
import {
  LOG_APP_NAME,
  LOG_FOOTER,
  LOG_REPORT_TITLE,
  addJobNote,
  deleteJobNote,
  deleteJobPhoto,
  formatNoteStamp,
  isPierDone,
  micropileBlocks,
  micropileTable,
  photoCaption,
  photosAfterResize,
  pierCsv,
  pierTotals,
  progressLabel,
  resizePiers,
  updateJobNote,
  updateJobPhoto,
  type JobPhoto,
  type PierLog,
  type PierMarker,
} from './pier-log'
import {
  copyLogPhotos,
  copyMap,
  deleteLogPhotos,
  deleteLogRecord,
  deleteMap,
  deletePhotoBlob,
  loadLogs,
  loadMap,
  loadPhoto,
  newLog,
  saveMap,
  savePhoto,
  upsertLog,
} from './pier-store'

let log: PierLog = newLog(crypto.randomUUID())
let mapUrl: string | null = null
let saveTimer = 0
const photoUrls = new Map<string, string>()

export function mountPierLog(root: HTMLElement): void {
  const existing = loadLogs()[0]
  log = existing ? structuredClone(existing) : newLog(crypto.randomUUID())
  root.innerHTML = view()
  bind(root)
  void refreshMap()
  void refreshPhotoUrls().then(() => render())
}

function view(): string {
  return `
    <div id="app-main">
      <header class="top">
        ${wordmarkSvg()}
        <p class="product">${LOG_APP_NAME}</p>
        <h1>Micropile log</h1>
        <p class="where">St. George, Utah</p>
      </header>
      <section class="card" id="pier-job">
        <h2>Job</h2>
        <label class="field" for="pier-job-name">Job name
          <input id="pier-job-name" type="text" autocomplete="off" />
        </label>
        <label class="field" for="pier-address">Address
          <input id="pier-address" type="text" autocomplete="off" />
        </label>
        <div class="grid-2">
          <label class="field" for="pier-start">Start date
            <input id="pier-start" type="date" />
          </label>
          <label class="field" for="pier-end">End date
            <input id="pier-end" type="date" />
          </label>
        </div>
        <label class="field" for="pier-bar-type">Bar type
          <input id="pier-bar-type" type="text" autocomplete="off" />
        </label>
        <label class="field" for="pier-crew">Crew / foreman
          <input id="pier-crew" type="text" autocomplete="off" />
        </label>
        <label class="field" for="pier-count">Number of micropiles
          <input id="pier-count" type="number" inputmode="numeric" min="1" step="1" />
        </label>
        <p class="total-ft" id="pier-progress"></p>
        <p class="banner banner-warn" id="pier-warning" hidden></p>
      </section>
      <section class="card" id="pier-list">
        <h2>Micropiles</h2>
        <div id="pier-rows"></div>
      </section>
      <section class="card" id="pier-map">
        <h2>Site map</h2>
        <label class="btn" for="map-file">Add site photo</label>
        <input id="map-file" type="file" accept="image/*" hidden />
        <p class="note">Use the camera or photo library. Tap the picture to place M1, M2, and the rest. Drag a marker to move it.</p>
        <div class="map-stage" id="map-stage" hidden>
          <img id="map-img" alt="Site map" />
          <div id="map-markers"></div>
        </div>
      </section>
      <section class="card" id="job-notes">
        <h2>Job notes</h2>
        <label class="field" for="note-draft">Note
          <textarea id="note-draft" rows="3" placeholder="What the crew should remember"></textarea>
        </label>
        <div class="actions">
          <button type="button" class="btn btn-primary" id="note-add">Add note</button>
        </div>
        <div id="note-list"></div>
      </section>
      <section class="card" id="job-photos">
        <h2>Job photos</h2>
        <label class="btn" for="photo-file">Add photos</label>
        <input id="photo-file" type="file" accept="image/*" multiple hidden />
        <p class="note">Camera or photo library. Add a caption and, if you want, the micropile it belongs to.</p>
        <div id="photo-grid" class="photo-grid"></div>
      </section>
      <section class="card" id="pier-saved">
        <h2>Saved logs</h2>
        <div class="actions">
          <button type="button" class="btn btn-primary" id="pier-new">New log</button>
          <button type="button" class="btn" id="pier-pdf">${LOG_REPORT_TITLE}</button>
          <button type="button" class="btn" id="pier-csv">Export CSV</button>
        </div>
        <div id="pier-log-list"></div>
      </section>
      <footer class="site-footer">
        <div>${LOG_FOOTER}</div>
        <p class="install">On iPhone, open Share and tap Add to Home Screen. After one visit the log stays on the phone.</p>
      </footer>
    </div>
    <div id="photo-viewer" class="photo-viewer" hidden>
      <button type="button" class="btn" id="photo-viewer-close">Close</button>
      <img id="photo-viewer-img" alt="Job photo" />
    </div>
    <div id="pdf-preview" hidden>
      <div class="preview-bar no-print">
        <button type="button" class="btn" id="close-preview">Back</button>
        <button type="button" class="btn" id="preview-download">Download PDF</button>
        <button type="button" class="btn btn-primary" id="do-print">Print / Save as PDF</button>
      </div>
      <article class="sheet" id="sheet"></article>
    </div>
  `
}

function bind(root: HTMLElement): void {
  root.addEventListener('input', (event) => {
    const target = event.target
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) return
    if (target.id === 'pier-count' || target.id === 'note-draft') return
    readHeader()
    if (target instanceof HTMLInputElement && target.closest('.mp-card')) readRow(target)
    if (target.classList.contains('photo-caption') || target.classList.contains('photo-link')) readPhoto(target)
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
  root.querySelector('#photo-file')?.addEventListener('change', () => {
    const input = root.querySelector<HTMLInputElement>('#photo-file')
    const files = input?.files
    if (files && files.length > 0) void onJobPhotos(files)
    if (input) input.value = ''
  })
  root.querySelector('#map-stage')?.addEventListener('click', (event) => onMapClick(event))
  root.querySelector('#pier-new')?.addEventListener('click', () => void onNew())
  root.querySelector('#pier-pdf')?.addEventListener('click', () => void onPdf())
  root.querySelector('#pier-csv')?.addEventListener('click', () => onCsv())
  root.querySelector('#note-add')?.addEventListener('click', () => onAddNote())
  root.querySelector('#photo-viewer-close')?.addEventListener('click', () => {
    document.getElementById('photo-viewer')?.setAttribute('hidden', '')
  })
  root.querySelector('#close-preview')?.addEventListener('click', () => closePreview())
  root.querySelector('#do-print')?.addEventListener('click', () => window.print())
  root.querySelector('#preview-download')?.addEventListener('click', () => void onPdf())
  root.querySelector('#pier-rows')?.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.mp-card')
    if ((event.target as HTMLElement).closest('input')) return
    row?.querySelector<HTMLInputElement>('.mp-final')?.focus()
  })
  root.querySelector('#pier-rows')?.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent) || event.key !== 'Enter') return
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.closest('.mp-card')) return
    event.preventDefault()
    const inputs = [...root.querySelectorAll<HTMLInputElement>('#pier-rows input')]
    const next = inputs[inputs.indexOf(input) + 1]
    next?.focus()
  })
  root.querySelector('#note-list')?.addEventListener('click', (event) => onNoteClick(event))
  root.querySelector('#photo-grid')?.addEventListener('click', (event) => void onPhotoClick(event))
}

function readHeader(): void {
  log.jobName = value('pier-job-name')
  log.address = value('pier-address')
  log.startDate = value('pier-start')
  log.endDate = value('pier-end')
  log.date = log.startDate
  log.barType = value('pier-bar-type')
  log.crew = value('pier-crew')
}

function value(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? ''
}

function readFeet(raw: string, previous: number | null): number | null {
  if (raw.trim() === '') return null
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : previous
}

function readRow(input: HTMLInputElement): void {
  const row = input.closest<HTMLElement>('.mp-card')
  const number = Number(row?.dataset.pier)
  const pier = log.piers.find((item) => item.number === number)
  if (!pier || !row) return
  pier.specifications = row.querySelector<HTMLInputElement>('.mp-spec')?.value ?? ''
  pier.mudDensity = row.querySelector<HTMLInputElement>('.mp-mud')?.value ?? ''
  pier.hammeringDepthFt = readFeet(row.querySelector<HTMLInputElement>('.mp-hammer')?.value ?? '', pier.hammeringDepthFt)
  pier.depthFt = readFeet(row.querySelector<HTMLInputElement>('.mp-final')?.value ?? '', pier.depthFt)
  pier.note = row.querySelector<HTMLInputElement>('.mp-note')?.value ?? ''
  const status = row.querySelector('.pier-status')
  if (status) status.textContent = isPierDone(pier) ? 'Done' : 'Open'
}

function readPhoto(input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): void {
  const card = input.closest<HTMLElement>('.photo-card')
  const id = card?.dataset.photo
  if (!id) return
  const caption = card.querySelector<HTMLInputElement>('.photo-caption')?.value ?? ''
  const link = card.querySelector<HTMLSelectElement>('.photo-link')?.value ?? ''
  const micropile = link === '' ? null : Number(link)
  log.photos = updateJobPhoto(log.photos, id, {
    caption,
    micropile: micropile !== null && Number.isFinite(micropile) ? micropile : null,
  })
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
  log.photos = photosAfterResize(log.photos, next)
  renderRows()
  renderMarkers()
  renderProgress()
  renderPhotoGrid()
  scheduleSave()
}

async function onPhoto(file: File): Promise<void> {
  const blob = await compressImage(file)
  await saveMap(log.id, blob)
  await refreshMap()
  scheduleSave()
}

async function onJobPhotos(files: FileList): Promise<void> {
  for (const file of files) {
    const blob = await compressImage(file)
    const photo: JobPhoto = {
      id: crypto.randomUUID(),
      caption: '',
      micropile: null,
      createdAt: new Date().toISOString(),
    }
    await savePhoto(log.id, photo.id, blob)
    photoUrls.set(photo.id, URL.createObjectURL(blob))
    log.photos = [...log.photos, photo]
  }
  renderPhotoGrid()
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

async function refreshPhotoUrls(): Promise<void> {
  for (const url of photoUrls.values()) URL.revokeObjectURL(url)
  photoUrls.clear()
  for (const photo of log.photos) {
    const blob = await loadPhoto(log.id, photo.id)
    if (blob) photoUrls.set(photo.id, URL.createObjectURL(blob))
  }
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
    label.textContent = `M${marker.pier}`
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
  setValue('pier-start', log.startDate)
  setValue('pier-end', log.endDate)
  setValue('pier-bar-type', log.barType)
  setValue('pier-crew', log.crew)
  setValue('pier-count', String(log.pierCount))
  renderRows()
  renderProgress()
  renderLogList()
  renderMarkers()
  renderNotes()
  renderPhotoGrid()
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
    const row = document.createElement('article')
    row.className = 'mp-card'
    row.dataset.pier = String(pier.number)
    const head = document.createElement('div')
    head.className = 'mp-card-head'
    const name = document.createElement('div')
    name.className = 'pier-name'
    name.textContent = `Micropile ${pier.number}`
    const status = document.createElement('div')
    status.className = 'pier-status'
    status.textContent = isPierDone(pier) ? 'Done' : 'Open'
    head.append(name, status)
    row.append(
      head,
      cardField(pier.number, 'specifications', 'Specifications', 'mp-spec', 'text', pier.specifications),
      cardField(pier.number, 'mud density', 'Mud density', 'mp-mud', 'text', pier.mudDensity),
      cardField(
        pier.number,
        'hammering depth in feet',
        'Hammering depth (ft)',
        'mp-hammer',
        'number',
        pier.hammeringDepthFt === null ? '' : String(pier.hammeringDepthFt),
      ),
      cardField(
        pier.number,
        'final depth in feet',
        'Final depth (ft)',
        'mp-final',
        'number',
        pier.depthFt === null ? '' : String(pier.depthFt),
      ),
      cardField(pier.number, 'note', 'Note', 'mp-note', 'text', pier.note),
    )
    host.append(row)
  }
}

function cardField(
  number: number,
  name: string,
  label: string,
  className: string,
  type: 'text' | 'number',
  valueText: string,
): HTMLLabelElement {
  const field = document.createElement('label')
  field.className = 'field'
  field.textContent = label
  const input = document.createElement('input')
  input.className = className
  input.type = type
  input.value = valueText
  input.autocomplete = 'off'
  input.setAttribute('aria-label', `Micropile ${number} ${name}`)
  if (type === 'number') {
    input.inputMode = 'decimal'
    input.min = '0'
    input.step = '0.1'
  }
  field.append(input)
  return field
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

function renderNotes(): void {
  const host = document.getElementById('note-list')
  if (!host) return
  host.replaceChildren()
  for (const note of log.notes) {
    const row = document.createElement('article')
    row.className = 'note-item'
    row.dataset.note = note.id
    const stamp = document.createElement('p')
    stamp.className = 'note-stamp'
    const edited = note.updatedAt !== note.createdAt ? ` · edited ${formatNoteStamp(note.updatedAt)}` : ''
    stamp.textContent = `${formatNoteStamp(note.createdAt)}${edited}`
    const body = document.createElement('p')
    body.className = 'note-text'
    body.textContent = note.text
    const actions = document.createElement('div')
    actions.className = 'actions'
    actions.append(textButton('Edit', 'note-edit'), textButton('Delete', 'note-delete', 'btn-danger'))
    row.append(stamp, body, actions)
    host.append(row)
  }
}

function onAddNote(): void {
  const draft = document.getElementById('note-draft') as HTMLTextAreaElement | null
  if (!draft) return
  const next = addJobNote(log.notes, draft.value, crypto.randomUUID(), new Date())
  if (next === log.notes) return
  log.notes = next
  draft.value = ''
  renderNotes()
  scheduleSave()
}

function onNoteClick(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  const row = target.closest<HTMLElement>('.note-item')
  const id = row?.dataset.note
  if (!row || !id) return
  if (target.classList.contains('note-delete')) {
    log.notes = deleteJobNote(log.notes, id)
    renderNotes()
    scheduleSave()
    return
  }
  if (target.classList.contains('note-edit')) beginNoteEdit(row, id)
  if (target.classList.contains('note-save')) saveNoteEdit(row, id)
  if (target.classList.contains('note-cancel')) renderNotes()
}

function beginNoteEdit(row: HTMLElement, id: string): void {
  const note = log.notes.find((item) => item.id === id)
  if (!note) return
  const body = row.querySelector('.note-text')
  const actions = row.querySelector('.actions')
  if (!body || !actions) return
  const area = document.createElement('textarea')
  area.className = 'note-editor'
  area.value = note.text
  body.replaceWith(area)
  actions.replaceChildren(textButton('Save', 'note-save', 'btn-primary'), textButton('Cancel', 'note-cancel'))
  area.focus()
}

function saveNoteEdit(row: HTMLElement, id: string): void {
  const area = row.querySelector<HTMLTextAreaElement>('.note-editor')
  if (!area) return
  log.notes = updateJobNote(log.notes, id, area.value, new Date())
  renderNotes()
  scheduleSave()
}

function renderPhotoGrid(): void {
  const host = document.getElementById('photo-grid')
  if (!host) return
  host.replaceChildren()
  for (const photo of log.photos) {
    const card = document.createElement('article')
    card.className = 'photo-card'
    card.dataset.photo = photo.id
    const thumb = document.createElement('button')
    thumb.type = 'button'
    thumb.className = 'photo-thumb'
    thumb.setAttribute('aria-label', photoCaption(photo))
    const img = document.createElement('img')
    img.alt = ''
    const url = photoUrls.get(photo.id)
    if (url) img.src = url
    thumb.append(img)
    const caption = document.createElement('input')
    caption.className = 'photo-caption'
    caption.type = 'text'
    caption.placeholder = 'Caption'
    caption.value = photo.caption
    caption.setAttribute('aria-label', 'Photo caption')
    const link = document.createElement('select')
    link.className = 'photo-link'
    link.setAttribute('aria-label', 'Micropile for this photo')
    const none = document.createElement('option')
    none.value = ''
    none.textContent = 'None'
    link.append(none)
    for (const pier of log.piers) {
      const option = document.createElement('option')
      option.value = String(pier.number)
      option.textContent = `Micropile ${pier.number}`
      link.append(option)
    }
    link.value = photo.micropile === null ? '' : String(photo.micropile)
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'btn btn-danger photo-delete'
    remove.textContent = 'Delete'
    card.append(thumb, caption, link, remove)
    host.append(card)
  }
}

async function onPhotoClick(event: Event): Promise<void> {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  const card = target.closest<HTMLElement>('.photo-card')
  const id = card?.dataset.photo
  if (!id) return
  if (target.closest('.photo-delete')) {
    log.photos = deleteJobPhoto(log.photos, id)
    const url = photoUrls.get(id)
    if (url) URL.revokeObjectURL(url)
    photoUrls.delete(id)
    await deletePhotoBlob(log.id, id)
    renderPhotoGrid()
    scheduleSave()
    return
  }
  if (target.closest('.photo-thumb')) {
    const url = photoUrls.get(id)
    const viewer = document.getElementById('photo-viewer')
    const img = document.getElementById('photo-viewer-img') as HTMLImageElement | null
    if (!url || !viewer || !img) return
    img.src = url
    viewer.hidden = false
  }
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
    meta.textContent = `${item.startDate || item.date} · ${progressLabel(pierTotals(item.piers))}`
    const actions = document.createElement('div')
    actions.className = 'actions'
    actions.append(
      textButton('Open', '', '', () => void openLog(item.id)),
      textButton('Duplicate', '', '', () => void duplicateLog(item.id)),
      textButton('Delete', '', 'btn-danger', () => void removeLog(item.id)),
    )
    row.append(title, meta, actions)
    host.append(row)
  }
}

function textButton(label: string, className = '', extra = '', onClick?: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `btn ${className} ${extra}`.trim()
  button.textContent = label
  if (onClick) button.addEventListener('click', onClick)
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
  await refreshPhotoUrls()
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
  await copyLogPhotos(id, copyId, found.photos.map((photo) => photo.id))
  upsertLog(copy)
  log = copy
  await refreshMap()
  await refreshPhotoUrls()
  render()
}

async function removeLog(id: string): Promise<void> {
  const found = loadLogs().find((item) => item.id === id)
  if (!found) return
  if (!confirm(`Delete ${found.jobName || 'this log'}?`)) return
  deleteLogRecord(id)
  await deleteMap(id)
  await deleteLogPhotos(id)
  if (log.id === id) {
    log = newLog(crypto.randomUUID())
    await refreshMap()
    await refreshPhotoUrls()
  }
  render()
}

async function onNew(): Promise<void> {
  upsertLog(log)
  log = newLog(crypto.randomUUID())
  await refreshMap()
  await refreshPhotoUrls()
  render()
}

function onCsv(): void {
  const blob = new Blob([pierCsv(log.piers, log.barType)], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileSlug(log.jobName)}-micropiles.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

async function onPdf(): Promise<void> {
  upsertLog(log)
  const logo = await loadLogo()
  const mapBlob = await loadMap(log.id)
  const mapDataUrl = mapBlob ? await renderMapWithMarkers(mapBlob, log.markers) : undefined
  const photos = await photoImages()
  fillPreview(mapDataUrl, photos)
  const doc = buildPierLogPdf(log, { logoDataUrl: logo, mapDataUrl, photos })
  document.getElementById('pdf-preview')?.removeAttribute('hidden')
  document.body.classList.add('pdf-open')
  window.scrollTo({ top: 0 })
  await sharePierPdf(doc, `${fileSlug(log.jobName)}-micropile-log.pdf`)
}

function closePreview(): void {
  document.getElementById('pdf-preview')?.setAttribute('hidden', '')
  document.body.classList.remove('pdf-open')
}

async function photoImages(): Promise<LogPhotoImage[]> {
  const images: LogPhotoImage[] = []
  for (const photo of log.photos) {
    const blob = await loadPhoto(log.id, photo.id)
    if (!blob) continue
    images.push({
      dataUrl: await blobToDataUrl(blob),
      caption: photo.caption,
      micropile: photo.micropile,
    })
  }
  return images
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

function fillPreview(mapDataUrl: string | undefined, photos: LogPhotoImage[]): void {
  const sheet = document.getElementById('sheet')
  if (!sheet) return
  const totals = pierTotals(log.piers)
  sheet.replaceChildren()
  sheet.insertAdjacentHTML('afterbegin', wordmarkSvg())
  sheet.append(para('doc-kicker', LOG_REPORT_TITLE))
  sheet.append(para('sheet-meta', LOG_APP_NAME))
  sheet.append(heading(log.jobName || 'Untitled job'))
  const headerBits = [
    log.address,
    log.startDate ? `Start date ${log.startDate}` : '',
    log.endDate ? `End date ${log.endDate}` : 'End date —',
    log.crew,
  ].filter(Boolean)
  sheet.append(para('sheet-meta', headerBits.join(' · ')))
  if (mapDataUrl) {
    const img = document.createElement('img')
    img.src = mapDataUrl
    img.alt = 'Site map with micropile markers'
    img.className = 'sheet-map'
    sheet.append(img)
  }
  const blocks = document.createElement('div')
  blocks.className = 'mp-blocks'
  for (const block of micropileBlocks(log.piers)) {
    const formed = micropileTable(block, log.barType)
    const table = document.createElement('table')
    table.className = 'mp-block'
    const head = document.createElement('tr')
    head.append(document.createElement('th'))
    for (const label of formed.headers) {
      const th = document.createElement('th')
      th.textContent = label
      head.append(th)
    }
    table.append(head)
    for (const row of formed.rows) {
      const tr = document.createElement('tr')
      const labelCell = document.createElement('th')
      labelCell.textContent = row.label
      tr.append(labelCell)
      for (const cell of row.cells) {
        const td = document.createElement('td')
        td.textContent = cell
        tr.append(td)
      }
      table.append(tr)
    }
    blocks.append(table)
  }
  sheet.append(blocks)
  const avg = totals.average === null ? '—' : format1(totals.average)
  sheet.append(
    para(
      'total-ft',
      `${progressLabel(totals)} · ${format1(totals.totalFt)} ft · avg ${avg} · min ${totals.min ?? '—'} · max ${totals.max ?? '—'}`,
    ),
  )
  sheet.append(heading('Job notes'))
  if (log.notes.length === 0) sheet.append(para('sheet-meta', '—'))
  for (const note of log.notes) {
    const edited = note.updatedAt !== note.createdAt ? ` · edited ${formatNoteStamp(note.updatedAt)}` : ''
    sheet.append(para('note-stamp', `${formatNoteStamp(note.createdAt)}${edited}`))
    sheet.append(para('note-text', note.text))
  }
  sheet.append(heading('Job photos'))
  if (photos.length === 0) sheet.append(para('sheet-meta', '—'))
  else {
    const grid = document.createElement('div')
    grid.className = 'sheet-photos'
    for (const photo of photos) {
      const figure = document.createElement('figure')
      const img = document.createElement('img')
      img.src = photo.dataUrl
      img.alt = photoCaption(photo)
      const cap = document.createElement('figcaption')
      cap.textContent = photoCaption(photo)
      figure.append(img, cap)
      grid.append(figure)
    }
    sheet.append(grid)
  }
  sheet.append(para('sheet-foot', LOG_FOOTER))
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
    return await blobToDataUrl(blob)
  } catch {
    return undefined
  }
}

function fileSlug(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return slug || 'micropile-log'
}
