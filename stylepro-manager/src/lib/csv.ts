/** Semicolons and the byte order mark are what Excel expects in French; a leading = or + would run as a formula. */
export function downloadCsv(name: string, rows: unknown[][]) {
  const cell = (value: unknown) => {
    const text = String(value ?? '')
    const safe = typeof value !== 'number' && /^[=+@\-\t\r]/.test(text) ? "'" + text : text
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `stylepro-${name}-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
