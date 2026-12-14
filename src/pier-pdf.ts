import { jsPDF } from 'jspdf'
import { APP_DOCUMENT_TITLE, FOOTER } from './model'
import { pierTotals, progressLabel, type PierLog, type PierMarker } from './pier-log'
import { shareOrDownload } from './pdf'

const MARGIN = 40
const PAGE_WIDTH = 612
const PAGE_HEIGHT = 792
const BOTTOM = 64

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
    doc.text(FOOTER, MARGIN, PAGE_HEIGHT - 32)
    doc.text(`${page} / ${pages}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 32, { align: 'right' })
  }
}

export function buildPierLogPdf(log: PierLog, options?: { logoDataUrl?: string; mapDataUrl?: string; compress?: boolean }): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: options?.compress ?? true })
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
  doc.text('Pier Log Report', MARGIN, y)
  y += 16
  doc.setFontSize(11)
  doc.text(APP_DOCUMENT_TITLE, MARGIN, y)
  y += 18
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  const info = [
    ['Job', log.jobName || 'Untitled job'],
    ['Address', log.address || '—'],
    ['Date', log.date || '—'],
    ['Crew', log.crew || '—'],
    ['Piers', String(log.pierCount)],
  ]
  for (const [label, value] of info) {
    doc.setFont('helvetica', 'bold')
    doc.text(label, MARGIN, y)
    doc.setFont('helvetica', 'normal')
    doc.text(value, MARGIN + 70, y)
    y += 14
  }
  y += 6
  if (options?.mapDataUrl) {
    const maxW = PAGE_WIDTH - MARGIN * 2
    const props = doc.getImageProperties(options.mapDataUrl)
    const height = Math.min(220, (props.height / props.width) * maxW)
    if (y + height > PAGE_HEIGHT - BOTTOM) {
      doc.addPage()
      y = MARGIN
    }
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
  if (y > PAGE_HEIGHT - BOTTOM - 20) {
    doc.addPage()
    y = MARGIN
  }
  doc.setFont('helvetica', 'bold')
  doc.text(summary, MARGIN, y)
  y += 18
  doc.setFillColor(247, 127, 75)
  doc.rect(MARGIN, y, PAGE_WIDTH - MARGIN * 2, 18, 'F')
  doc.setTextColor(20, 20, 20)
  doc.setFontSize(10)
  doc.text('Pier #', MARGIN + 6, y + 13)
  doc.text('Depth ft', MARGIN + 80, y + 13)
  doc.text('Note', MARGIN + 170, y + 13)
  y += 28
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(22, 22, 22)
  for (const pier of log.piers) {
    if (y > PAGE_HEIGHT - BOTTOM) {
      doc.addPage()
      y = MARGIN
    }
    doc.text(String(pier.number), MARGIN + 6, y)
    doc.text(pier.depthFt === null ? '—' : String(pier.depthFt), MARGIN + 80, y)
    doc.text(pier.note || '—', MARGIN + 170, y, { maxWidth: 340 })
    y += 16
  }
  footer(doc)
  return doc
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
    ctx.arc(x, y, 16, 0, Math.PI * 2)
    ctx.fillStyle = '#F77F4B'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#141414'
    ctx.stroke()
    ctx.fillStyle = '#141414'
    ctx.font = 'bold 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`P${marker.pier}`, x, y + 1)
  }
  return canvas.toDataURL('image/jpeg', 0.85)
}

export async function sharePierPdf(doc: jsPDF, filename: string): Promise<void> {
  await shareOrDownload(doc, filename)
}
