import { useEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Copies each column heading onto its cells as data-label. On phones the stylesheet turns table rows
 * into cards and prints that label beside the value, so no column is hidden behind a sideways scroll.
 */
export function useTableLabels(rootRef: RefObject<HTMLElement | null>, key: unknown) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    let frame = 0
    const label = () => {
      frame = 0
      root.querySelectorAll('table').forEach(table => {
        const headings = [...table.querySelectorAll('thead tr:last-child th')].map(cell => cell.textContent?.trim() ?? '')
        if (!headings.length) return
        table.querySelectorAll('tbody tr').forEach(row => {
          const cells = [...row.children] as HTMLTableCellElement[]
          if (cells.length !== headings.length) return
          cells.forEach((cell, index) => { if (cell.dataset.label !== headings[index]) cell.dataset.label = headings[index] })
        })
      })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(label) }
    schedule()
    const observer = new MutationObserver(schedule)
    observer.observe(root, { subtree: true, childList: true, characterData: true })
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [rootRef, key])
}
