import { useEffect, useRef, type RefObject } from 'react'

/** Closes a menu on a press outside it or on Escape. */
export function useDismiss(open: boolean, root: RefObject<HTMLElement | null>, close: () => void) {
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) latest.current() }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') latest.current() }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
  }, [open, root])
}
