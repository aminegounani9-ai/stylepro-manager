import { translateDocument } from '../i18n/translate'

export type PrintPageFormat = 'auto' | 'a4' | 'a4-landscape' | 'thermal' | 'thermal-58'

type PrintProfile = { logo_url?: string | null; phone?: string | null; address?: string | null; whatsapp?: string | null }

type PrintPreviewOptions = {
  title: string
  storeName: string
  subtitle?: string
  /** A function when a ticket needs another layout than a sheet: the format can be changed in the preview. */
  content: string | ((thermal: boolean) => string)
  format?: PrintPageFormat
  popup?: Window | null
}

type PrintColumn = string | { label: string; align?: 'start' | 'center' | 'end' }
type PrintTableOptions = Omit<PrintPreviewOptions, 'content'> & {
  summary?: [label: string, value: string | number][]
  columns: PrintColumn[]
  rows: (string | number | null | undefined)[][]
  note?: string
  empty?: string
}

const FORMATS: [PrintPageFormat, string][] = [
  ['auto', 'Papier de l’imprimante'], ['a4', 'A4 portrait'], ['a4-landscape', 'A4 paysage'], ['thermal', 'Ticket 80 mm'], ['thermal-58', 'Ticket 58 mm'],
]
const FORMAT_KEY = 'stylepro-print-format:'

function getStorePrintProfile(): PrintProfile {
  try {
    const storeId = localStorage.getItem('stylepro-active-store-id')
    const raw = storeId ? localStorage.getItem('stylepro-store-print-profile:' + storeId) : null
    if (!raw) return {}
    const parsed = JSON.parse(raw) as PrintProfile
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch { return {} }
}

export function escapePrintHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

/** The general paper setting was changed: it applies again to every kind of document. */
export function forgetPrintFormats() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(FORMAT_KEY)) localStorage.removeItem(key)
}

const isTicket = (format: PrintPageFormat) => format === 'thermal' || format === 'thermal-58'

/** Tickets, and any document sent to a narrow printer: black on white, one column, wide tables turned into short records. */
const ticketStyles = (scope: string) => `
  ${scope} .document{color:#000;font-size:12px;line-height:1.35}
  ${scope} .document *{color:#000}
  ${scope} .document-brand{display:block;margin-bottom:8px;padding-bottom:8px;border-bottom:1px dashed #000;text-align:center}
  ${scope} .document-logo{max-width:34mm;max-height:18mm;margin:0 auto 5px}
  ${scope} .document-store{font-size:16px}
  ${scope} .document-title{font-size:14px}
  ${scope} .document-side{margin-top:4px;text-align:center;font-size:11px}
  ${scope} .document-content :is(h2,h3){font-size:13px;margin:10px 0 5px}
  ${scope} .document-content table{margin:8px 0;font-size:12px}
  ${scope} .document-content :is(th,td){padding:4px 2px;border:0;border-bottom:1px dashed #777;background:none}
  ${scope} .document-content tbody tr:nth-child(even) td{background:none}
  ${scope} .summary-grid{display:block;margin:6px 0}
  ${scope} .summary-card{display:flex;justify-content:space-between;gap:8px;padding:3px 0;border:0;border-bottom:1px dashed #777;border-radius:0;background:none}
  ${scope} .summary-card :is(span,strong){margin:0;font-size:12px}
  ${scope} .deposit-signatures{display:block}
  ${scope} .deposit-signatures span{display:block;margin-top:12px;padding-bottom:12mm}
  ${scope} .document-footer{display:block;text-align:center;font-size:10px;border-top:1px dashed #000}
  ${scope} table.wide,${scope} table.wide tbody{display:block}
  ${scope} table.wide :is(colgroup,thead){display:none}
  ${scope} table.wide tr{display:block;padding:5px 0;border-bottom:1px dashed #000}
  ${scope} table.wide td{display:flex;justify-content:space-between;gap:8px;padding:1px 0;border:0;text-align:end!important}
  ${scope} table.wide td::before{content:attr(data-label);flex:none;font-weight:400}
  ${scope} table.wide td:first-child{display:block;font-weight:700;text-align:start!important}
  ${scope} table.wide td:first-child::before{content:none}
`

const NUMERIC = /^[-+−]?\s?\d[\d\s.,\u00a0\u202f]*(?:%|DZD|DA|EUR|USD|MAD|TND|m)?$/

/** Next to Arabic, "0550 00 11" would read "11 00 0550": a narrow space keeps the groups of a number in order. */
function keepNumbersInOrder(root: HTMLElement) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const next = (node.nodeValue ?? '').replace(/(\d)[ \u00a0](?=\d{2,3}(?![\d:]))/g, '$1\u202f')
    if (next !== node.nodeValue) node.nodeValue = next
  }
}

/** Amounts line up on the right, and each cell knows its heading for the ticket layout. */
function prepareTables(root: HTMLElement) {
  for (const table of root.querySelectorAll('table')) {
    const headings = [...table.querySelectorAll('thead th')]
    const rows = [...table.querySelectorAll<HTMLTableRowElement>('tbody tr')].filter(row => row.cells.length === headings.length)
    if (!headings.length || !rows.length) continue
    table.classList.toggle('wide', headings.length > 3)
    headings.forEach((heading, column) => {
      const cells = rows.map(row => row.cells[column])
      const filled = cells.map(cell => cell.textContent?.trim() ?? '').filter(text => text && text !== '—')
      // A phone number or a barcode is a text, not an amount.
      const numeric = column > 0 && filled.length > 0 && filled.every(text => NUMERIC.test(text) && !/^0\d|^\d{8,}$/.test(text))
      if (numeric) for (const cell of [heading, ...cells]) cell.classList.add('num')
      for (const cell of cells) {
        cell.dataset.label = heading.textContent?.trim() ?? ''
        // References and dates contain hyphens, where a line would otherwise break.
        if (/^\S{2,22}$/.test(cell.textContent?.trim() ?? '')) cell.classList.add('code')
      }
    })
  }
}

/**
 * Opens a branded, on-screen document preview. Printing is user-triggered from
 * the preview toolbar so the document can be checked, and its paper changed,
 * before opening the native print dialog / Save as PDF flow.
 */
export function openPrintPreview({
  title,
  storeName,
  subtitle = '',
  content,
  format = 'auto',
  popup: suppliedPopup,
}: PrintPreviewOptions): boolean {
  const popup = suppliedPopup === undefined ? window.open('', '_blank') : suppliedPopup
  if (!popup || popup.closed) return false

  const formatKey = FORMAT_KEY + title.replace(/\s*#.*$/, '')
  const remembered = localStorage.getItem(formatKey) as PrintPageFormat | null
  const initialFormat: PrintPageFormat = remembered && FORMATS.some(([key]) => key === remembered) ? remembered
    : format === 'auto' && localStorage.getItem('stylepro-print-size') === '80mm' ? 'thermal' : format
  const profile = getStorePrintProfile()
  const logoUrl = typeof profile.logo_url === 'string' && /^https?:\/\//i.test(profile.logo_url) ? profile.logo_url : ''
  const contact = [
    profile.phone ? 'Téléphone : ' + escapePrintHtml(profile.phone) : '',
    profile.whatsapp && profile.whatsapp !== profile.phone ? 'WhatsApp : ' + escapePrintHtml(profile.whatsapp) : '',
    profile.address ? escapePrintHtml(profile.address) : '',
  ].filter(Boolean).map(line => `<div>${line}</div>`).join('')

  popup.document.open()
  popup.document.write(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapePrintHtml(title)} — ${escapePrintHtml(storeName)}</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:#e6e7f0;color:#1a1c34;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans Arabic',Tahoma,sans-serif}
  .preview-toolbar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;padding:12px 18px;background:#1b1b55;color:#fff}
  .preview-toolbar strong{font-size:15px}
  .preview-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .preview-actions label{display:flex;align-items:center;gap:8px;font-size:14px}
  .preview-actions :is(button,select){min-height:44px;padding:0 14px;border:1px solid #ffffff55;border-radius:10px;background:#ffffff1a;color:#fff;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer}
  .preview-actions select option{color:#1a1c34}
  .preview-actions .primary{border-color:#f2a516;background:#f2a516;color:#1a1c34}
  .preview-actions :focus-visible{outline:3px solid #fff;outline-offset:2px}
  .preview-hint{flex-basis:100%;margin:0;color:#cfd0ee;font-size:13px}
  .document{width:min(100% - 32px,210mm);min-height:120mm;margin:24px auto;padding:12mm;background:#fff;box-shadow:0 6px 28px #1b1b5524;font-size:13px;line-height:1.45;overflow-wrap:break-word}
  [data-format=a4] .document{min-height:297mm}
  [data-format=a4-landscape] .document{width:min(100% - 32px,297mm);min-height:210mm}
  [data-format=thermal] .document{width:80mm;min-height:0;padding:4mm}
  [data-format=thermal-58] .document{width:58mm;min-height:0;padding:3mm}
  .document-brand{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding-bottom:12px;margin-bottom:16px;border-bottom:2px solid #3a3ac2}
  .document-logo{display:block;max-width:42mm;max-height:20mm;margin-bottom:8px;object-fit:contain}
  .document-store{font-size:18px;font-weight:700}
  .document-title{margin:4px 0;font-size:22px;line-height:1.2;color:#3a3ac2}
  .document-subtitle{margin:0;color:#565a78}
  .document-side{flex:0 1 38%;color:#565a78;font-size:12px;text-align:end}
  .document-content :is(h2,h3){margin:18px 0 8px;font-size:16px;break-after:avoid}
  .document-content p{margin:7px 0}
  .document-content table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px}
  .document-content :is(th,td){padding:7px 8px;border-bottom:1px solid #d5d7e6;text-align:start;vertical-align:top}
  .document-content th{border-bottom:1.5px solid #3a3ac2;background:#eeeefb;font-weight:700}
  .document-content tbody tr:nth-child(even) td{background:#f8f8fd}
  .document-content .num{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
  .document-content .code{white-space:nowrap}
  .document-content small{font-size:.92em;color:#565a78}
  .document-content .fill-in{display:inline-block;min-width:18mm;height:6mm;border:1px solid #8b8fae;border-radius:3px}
  .summary-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(38mm,1fr));gap:8px;margin:12px 0}
  .summary-card{padding:9px 11px;border:1px solid #d5d7e6;border-radius:8px;background:#f8f8fd;break-inside:avoid}
  .summary-card span{display:block;color:#565a78;font-size:12px}
  .summary-card strong{display:block;margin-top:3px;font-size:15px;overflow-wrap:anywhere}
  .deposit-receipt-banner,.deposit-receipt-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;margin-bottom:8px}
  .deposit-receipt-banner{font-size:15px;font-weight:700}
  .deposit-signatures{display:flex;gap:24px;margin-top:20px;break-inside:avoid}
  .deposit-signatures span{flex:1;padding-bottom:20mm;border-bottom:1px solid #8b8fae}
  .deposit-receipt-note{color:#565a78;font-size:12px}
  .order-report-card{margin-top:16px;padding-top:4px;border-top:1px solid #d5d7e6}
  .document-footer{margin-top:20px;padding-top:8px;border-top:1px solid #d5d7e6;color:#565a78;font-size:11px;break-inside:avoid}
  ${ticketStyles(':is([data-format=thermal],[data-format=thermal-58])')}
  [data-format=thermal-58] .document-content table,[data-format=thermal-58] .document{font-size:11px}
  @media(max-width:700px){
    .preview-toolbar{padding:10px 12px}
    .preview-actions{width:100%}
    .preview-actions label{flex:1 1 100%}
    .preview-actions select{flex:1}
    .preview-actions button{flex:1}
    :is([data-format=auto],[data-format=a4],[data-format=a4-landscape]) .document{width:calc(100% - 16px);min-height:0;margin:8px auto;padding:14px;overflow-x:auto}
  }
  @media print{
    html,body{background:#fff!important}
    .preview-toolbar{display:none!important}
    [data-format] .document{width:auto;min-height:0;margin:0;padding:0;box-shadow:none;overflow:visible}
    [data-format=thermal] .document{width:72mm}
    [data-format=thermal-58] .document{width:50mm}
    .document *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
    .document-content thead{display:table-header-group}
    .document-content tr{break-inside:avoid;page-break-inside:avoid}
  }
  @media print and (max-width:100mm){${ticketStyles('[data-format=auto]')}}
</style>
<style id="page-size"></style>
</head>
<body data-format="${initialFormat}">
  <div class="preview-toolbar">
    <strong>${escapePrintHtml(title)}</strong>
    <div class="preview-actions">
      <label>Papier<select id="print-format">${FORMATS.map(([key, label]) => `<option value="${key}"${key === initialFormat ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      <button class="primary" id="print-document" type="button">Imprimer ou enregistrer en PDF</button>
      <button id="close-preview" type="button">Fermer</button>
    </div>
    <p class="preview-hint">Dans la fenêtre d’impression, choisissez la même taille de papier.</p>
  </div>
  <main class="document">
    <header class="document-brand">
      <div>${logoUrl ? `<img class="document-logo" src="${escapePrintHtml(logoUrl)}" alt="">` : ''}<div class="document-store">${escapePrintHtml(storeName)}</div><h1 class="document-title">${escapePrintHtml(title)}</h1><p class="document-subtitle">${escapePrintHtml(subtitle)}</p></div>
      <div class="document-side">${contact}<div>${escapePrintHtml(new Date().toLocaleString('fr-DZ', { dateStyle: 'short', timeStyle: 'short' }))}</div></div>
    </header>
    <section class="document-content"></section>
    <footer class="document-footer">Document généré par StylePro Manager</footer>
  </main>
</body>
</html>`)
  popup.document.close()

  const target = popup.document
  const render = (next: PrintPageFormat) => {
    const ticket = isTicket(next)
    target.body.dataset.format = next
    // Page numbers are drawn by the browser in the margin; the paper of a ticket is left to its printer.
    target.getElementById('page-size')!.textContent = ticket ? '@page{margin:3mm}'
      : `@page{${next === 'a4' ? 'size:A4 portrait;' : next === 'a4-landscape' ? 'size:A4 landscape;' : ''}margin:12mm;@bottom-right{content:counter(page) " / " counter(pages);font:10px Arial;color:#565a78}}
        ${next === 'auto' ? '@media (max-width:100mm){@page{margin:3mm}}' : ''}`
    const section = target.querySelector<HTMLElement>('.document-content')!
    section.innerHTML = typeof content === 'string' ? content : content(ticket)
    translateDocument(target)
    prepareTables(section)
    keepNumbersInOrder(target.querySelector<HTMLElement>('.document')!)
  }
  render(initialFormat)

  target.getElementById('print-format')?.addEventListener('change', event => {
    const next = (event.target as HTMLSelectElement).value as PrintPageFormat
    localStorage.setItem(formatKey, next)
    render(next)
  })
  target.getElementById('print-document')?.addEventListener('click', () => {
    const logo = target.querySelector<HTMLImageElement>('.document-logo')
    if (!logo || logo.complete) { popup.print(); return }
    // Without this wait, a slow connection prints the document before its logo.
    let printed = false
    const print = () => { if (!printed) { printed = true; popup.print() } }
    logo.addEventListener('load', print); logo.addEventListener('error', print)
    popup.setTimeout(print, 3000)
  })
  target.getElementById('close-preview')?.addEventListener('click', () => popup.close())
  return true
}

/** The usual report: a few totals, then a table. */
export function printTable({ summary = [], columns, rows, note, empty = 'Aucune donnée à imprimer.', ...options }: PrintTableOptions): boolean {
  const cards = summary.map(([label, value]) => `<div class="summary-card"><span>${escapePrintHtml(label)}</span><strong>${escapePrintHtml(value)}</strong></div>`).join('')
  const aligned = columns.map(column => typeof column === 'string' ? { label: column, style: '' } : { label: column.label, style: column.align ? ` style="text-align:${column.align}"` : '' })
  const head = aligned.map(column => `<th${column.style}>${escapePrintHtml(column.label)}</th>`).join('')
  const body = rows.map(row => `<tr>${row.map((cell, index) => `<td${aligned[index].style}>${cell === '' || cell === null || cell === undefined ? '—' : escapePrintHtml(cell)}</td>`).join('')}</tr>`).join('')
  return openPrintPreview({
    ...options,
    content: `${cards ? `<div class="summary-grid">${cards}</div>` : ''}${rows.length ? `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>` : `<p>${escapePrintHtml(empty)}</p>`}${note ? `<p>${escapePrintHtml(note)}</p>` : ''}`,
  })
}
