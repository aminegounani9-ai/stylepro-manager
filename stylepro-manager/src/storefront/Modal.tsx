import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/** Native dialog: the browser handles focus, Escape and the inert page behind it. */
export default function Modal({ className, label, onClose, children }: { className: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className={className} aria-label={label}
    onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); onClose() } }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>{children}</dialog>
}
