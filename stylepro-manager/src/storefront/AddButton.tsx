import { useEffect, useRef, useState } from 'react'
import { Check, ShoppingBag } from 'lucide-react'

/** Confirms on the button itself, where the customer is already looking. */
export default function AddButton({ label, doneLabel, disabled, onAdd, className = '' }: { label: string; doneLabel: string; disabled?: boolean; onAdd: () => void; className?: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return <button type="button" className={`sf-button sf-add ${done ? 'is-done ' : ''}${className}`} disabled={disabled} onClick={() => {
    onAdd()
    setDone(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setDone(false), 1500)
  }}>{done ? <Check size={18} /> : <ShoppingBag size={18} />}<span aria-live="polite">{done ? doneLabel : label}</span></button>
}
