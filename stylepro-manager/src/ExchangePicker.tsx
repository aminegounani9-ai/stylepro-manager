import { useState } from 'react'
import { Minus, Plus, ScanBarcode, Trash2 } from 'lucide-react'
import './feature-panels.css'

export type ExchangeChoice = { variant_id: string; quantity: number }
type Article = { id: string; name: string; sku: string; codes: (string | null)[]; size: string | null; color: string | null; price: number; stock: number }
type Props = {
  articles: Article[]; choices: ExchangeChoice[]; refund: number; total: number; method: 'cash' | 'card'; currency: string; disabled: boolean
  onChange: (choices: ExchangeChoice[]) => void; onMethod: (method: 'cash' | 'card') => void
}

const describe = (article: Article) => [article.sku, article.size, article.color].filter(Boolean).join(' · ')

/** Choice of the replacement articles, with the difference to pay or give back. */
export default function ExchangePicker({ articles, choices, refund, total, method, currency, disabled, onChange, onMethod }: Props) {
  const [query, setQuery] = useState('')
  const money = (value: number) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = words.length ? articles.filter(article => article.stock > 0 && words.every(word => [article.name, ...article.codes, article.size, article.color].join(' ').toLowerCase().includes(word))).slice(0, 8) : []
  const difference = Math.round((total - refund) * 100) / 100

  function setQuantity(id: string, quantity: number) {
    const stock = articles.find(article => article.id === id)?.stock ?? 0
    onChange(quantity < 1 ? choices.filter(choice => choice.variant_id !== id) : choices.map(choice => choice.variant_id === id ? { ...choice, quantity: Math.min(quantity, stock) } : choice))
  }
  function add(article: Article) {
    const chosen = choices.find(choice => choice.variant_id === article.id)
    if (chosen) setQuantity(article.id, chosen.quantity + 1)
    else onChange([...choices, { variant_id: article.id, quantity: 1 }])
    setQuery('')
  }

  return <div className="fp fp-exchange">
    <h3>Article de remplacement</h3>
    <label className="field">Chercher ou scanner l’article
      <input value={query} disabled={disabled} onChange={event => setQuery(event.target.value)} placeholder="Nom, taille, couleur ou code-barres" onKeyDown={event => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        const code = query.trim().toLowerCase()
        const article = articles.find(item => item.stock > 0 && item.codes.some(value => value?.toLowerCase() === code)) ?? (matches.length === 1 ? matches[0] : undefined)
        if (article) add(article)
      }} />
    </label>
    {matches.length > 0 && <div className="fp-lines">{matches.map(article => <div key={article.id}>
      <span><strong>{article.name}</strong><small>{describe(article)}</small></span>
      <button type="button" className="secondary-button" onClick={() => add(article)}><Plus size={15} /> {money(article.price)}</button>
    </div>)}</div>}
    {words.length > 0 && !matches.length && <p className="fp-note"><ScanBarcode size={15} /> Aucun article en stock ne correspond.</p>}
    {choices.length > 0 && <>
      <div className="fp-lines">{choices.map(choice => {
        const article = articles.find(item => item.id === choice.variant_id)
        return article && <div key={choice.variant_id}>
          <span><strong>{article.name}</strong><small>{describe(article)}</small></span>
          <span className="fp-actions">
            <button type="button" className="icon-button" disabled={disabled} aria-label={choice.quantity > 1 ? 'Diminuer la quantité' : 'Retirer l’article'} onClick={() => setQuantity(article.id, choice.quantity - 1)}>{choice.quantity > 1 ? <Minus size={15} /> : <Trash2 size={15} />}</button>
            <strong>{choice.quantity}</strong>
            <button type="button" className="icon-button" disabled={disabled || choice.quantity >= article.stock} aria-label="Augmenter la quantité" onClick={() => setQuantity(article.id, choice.quantity + 1)}><Plus size={15} /></button>
          </span>
        </div>
      })}</div>
      <div className="fp-kpis">
        <div><span>Valeur du retour</span><strong>{money(refund)}</strong></div>
        <div><span>Nouvel achat</span><strong>{money(total)}</strong></div>
        <div><span>{difference > 0 ? 'Le client paie' : difference < 0 ? 'À rendre au client' : 'Différence'}</span><strong>{money(Math.abs(difference))}</strong></div>
      </div>
      {difference !== 0 && <label className="field">Différence réglée par<select value={method} disabled={disabled} onChange={event => onMethod(event.target.value as 'cash' | 'card')}><option value="cash">Espèces</option><option value="card">Carte</option></select></label>}
    </>}
  </div>
}
