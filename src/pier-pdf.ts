import { jsPDF } from 'jspdf'
import {
  LOG_APP_NAME,
  LOG_FOOTER,
  LOG_REPORT_TITLE,
  formatNoteStamp,
  micropileBlocks,
  micropileTable,
  photoCaption,
  pierTotals,
  progressLabel,
  type PierLog,
  type PierMarker,
} from './pier-log'
import { shareOrDownload } from './pdf'

const MARGIN = 36
const PAGE_WIDTH = 792
const PAGE_HEIGHT = 612
const BOTTOM = 52

export interface LogPhotoImage {
  dataUrl: string
  caption: string
  micropile: number | null
}

function footer(doc: jsPDF): void {
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(247, 127, 75)
    doc.setLineWidth(1)
    doc.line(MARGIN, PAGE_HEIGHT - 48, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 48)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(22, 22, 22)
    doc.text(LOG_FOOTER, MARGIN, PAGE_HEIGHT - 32)
    doc.text(`${page} / ${pages}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 32, { align: 'right' })
  }
}

function need(doc: jsPDF, y: number, height: number): number {
  if (y + height <= PAGE_HEIGHT - BOTTOM) return y
  doc.addPage()
  return MARGIN
}

export function buildPierLogPdf(
  log: PierLog,
  options?: { logoDataUrl?: string; mapDataUrl?: string; photos?: LogPhotoImage[]; compress?: boolean },
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter', compress: options?.compress ?? true })
  let y = MARGIN
  if (options?.logoDataUrl) {
    const logoWidth = 220
    const logoHeight = logoWidth * (142 / 427)
    doc.addImage(options.logoDataUrl, 'PNG', MARGIN, y, logoWidth, logoHeight)
    y += logoHeight + 8
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(22, 22, 22)
  doc.text(LOG_REPORT_TITLE, MARGIN, y)
  y += 16
  doc.setFontSize(11)
  doc.text(LOG_APP_NAME, MARGIN, y)
  y += 18
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  const info = [
    ['Job', log.jobName || 'Untitled job'],
    ['Start Date', log.startDate || '—'],
    ['End Date', log.endDate || '—'],
    ['Micropiles', String(log.pierCount)],
  ]
  if (log.address.trim()) info.splice(1, 0, ['Address', log.address])
  if (log.crew.trim()) info.push(['Crew', log.crew])
  for (const [label, value] of info) {
    doc.setFont('helvetica', 'bold')
    doc.text(label, MARGIN, y)
    doc.setFont('helvetica', 'normal')
    doc.text(value, MARGIN + 88, y)
    y += 14
  }
  y += 6
  if (options?.mapDataUrl) {
    const maxW = PAGE_WIDTH - MARGIN * 2
    const props = doc.getImageProperties(options.mapDataUrl)
    const height = Math.min(220, (props.height / props.width) * maxW)
    y = need(doc, y, height)
    doc.addImage(options.mapDataUrl, 'JPEG', MARGIN, y, maxW, height)
    y += height + 16
  }
  const totals = pierTotals(log.piers)
  const summary = [
    progressLabel(totals),
    `Total ${formatFt(totals.totalFt)} ft`,
    `Avg ${formatFt(totals.average)}`,
    `Min ${formatFt(totals.min)}`,
    `Max ${formatFt(totals.max)}`,
  ].join('   ')
  y = need(doc, y, 20)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(22, 22, 22)
  doc.text(summary, MARGIN, y)
  y += 18
  y = drawMpBlocks(doc, y, log)
  y = drawNotes(doc, y + 8, log)
  y = drawPhotos(doc, y + 8, options?.photos ?? [])
  footer(doc)
  return doc
}

function drawMpBlocks(doc: jsPDF, start: number, log: PierLog): number {
  let y = start
  const labelW = 108
  const tableW = PAGE_WIDTH - MARGIN * 2
  const rowH = 16
  for (const block of micropileBlocks(log.piers)) {
    const table = micropileTable(block, log.barType)
    const colW = (tableW - labelW) / Math.max(1, block.length)
    const height = (table.rows.length + 1) * rowH
    y = need(doc, y, height)
    doc.setDrawColor(20, 20, 20)
    doc.setLineWidth(0.7)
    doc.setTextColor(20, 20, 20)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.rect(MARGIN, y, labelW, rowH)
    table.headers.forEach((header, index) => {
      const x = MARGIN + labelW + index * colW
      doc.rect(x, y, colW, rowH)
      doc.text(header, x + colW / 2, y + 11, { align: 'center', maxWidth: colW - 4 })
    })
    table.rows.forEach((row, rowIndex) => {
      const rowY = y + (rowIndex + 1) * rowH
      doc.setFont('helvetica', 'bold')
      doc.rect(MARGIN, rowY, labelW, rowH)
      doc.text(row.label, MARGIN + 4, rowY + 11)
      row.cells.forEach((cell, index) => {
        const x = MARGIN + labelW + index * colW
        doc.rect(x, rowY, colW, rowH)
        doc.setFont('helvetica', 'normal')
        doc.text(cell, x + colW / 2, rowY + 11, { align: 'center', maxWidth: colW - 4 })
      })
    })
    y += height + 14
  }
  return y
}

function drawNotes(doc: jsPDF, start: number, log: PierLog): number {
  let y = need(doc, start, 24)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Job notes', MARGIN, y)
  y += 16
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  if (log.notes.length === 0) {
    doc.text('—', MARGIN, y)
    return y + 14
  }
  for (const note of log.notes) {
    const lines = doc.splitTextToSize(note.text, PAGE_WIDTH - MARGIN * 2)
    y = need(doc, y, 14 + lines.length * 12)
    doc.setFont('helvetica', 'bold')
    doc.text(formatNoteStamp(note.createdAt), MARGIN, y)
    y += 12
    doc.setFont('helvetica', 'normal')
    doc.text(lines, MARGIN, y)
    y += lines.length * 12 + 6
  }
  return y
}

function drawPhotos(doc: jsPDF, start: number, photos: LogPhotoImage[]): number {
  let y = need(doc, start, 24)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(22, 22, 22)
  doc.text('Job photos', MARGIN, y)
  y += 14
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  if (photos.length === 0) {
    doc.text('—', MARGIN, y)
    return y + 14
  }
  const gap = 12
  const colW = (PAGE_WIDTH - MARGIN * 2 - gap) / 2
  let col = 0
  let rowTop = y
  let rowHeight = 0
  for (const photo of photos) {
    const caption = photoCaption(photo)
    const capLines = doc.splitTextToSize(caption, colW)
    let imgH = 110
    try {
      const props = doc.getImageProperties(photo.dataUrl)
      imgH = Math.min(140, (props.height / props.width) * colW)
    } catch {
      imgH = 0
    }
    const blockH = imgH + 8 + capLines.length * 11 + 10
    if (col === 0) rowTop = need(doc, rowTop, blockH)
    const x = MARGIN + col * (colW + gap)
    if (imgH > 0) {
      try {
        const format = photo.dataUrl.includes('image/png') ? 'PNG' : 'JPEG'
        doc.addImage(photo.dataUrl, format, x, rowTop, colW, imgH)
      } catch {
        imgH = 0
      }
    }
    doc.text(capLines, x, rowTop + imgH + 12)
    rowHeight = Math.max(rowHeight, blockH)
    col += 1
    if (col === 2) {
      col = 0
      rowTop += rowHeight
      rowHeight = 0
    }
  }
  return col === 0 ? rowTop : rowTop + rowHeight
}

function formatFt(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export async function renderMapWithMarkers(blob: Blob, markers: PierMarker[]): Promise<string> {
  const bitmap = await createImageBitmap(blob)
  const width = Math.min(1000, bitmap.width)
  const height = Math.round(bitmap.height * (width / bitmap.width))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(bitmap, 0, 0, width, height)
  for (const marker of markers) {
    const x = marker.x * width
    const y = marker.y * height
    ctx.beginPath()
    ctx.arc(x, y, 18, 0, Math.PI * 2)
    ctx.fillStyle = '#F77F4B'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#141414'
    ctx.stroke()
    ctx.fillStyle = '#141414'
    ctx.font = 'bold 13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`M${marker.pier}`, x, y + 1)
  }
  return canvas.toDataURL('image/jpeg', 0.85)
}

export async function sharePierPdf(doc: jsPDF, filename: string): Promise<void> {
  await shareOrDownload(doc, filename)
}
