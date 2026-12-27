import { useCallback, useMemo, useRef, useState } from 'react'
import { ClipboardCheck, ClipboardList, Minus, Plus, ScanBarcode, Trash2 } from 'lucide-react'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import { uiText } from './i18n/translate'
import { useFeatureData } from './useFeatureData'
import './feature-panels.css'

type Variant = { id: string; product_id: string; sku: string; barcode: string | null; qr_token: string | null; size: string | null; color: string | null }
type Location = { id: string; name: string }
type Movement = { variant_id: string; quantity_delta: number; reason: string | null; created_at: string }
/** Counting can take hours: it is kept on the device and survives closing the app. */
type Draft = { id: string; locationId: string; clockOffset: number; counts: Record<string, { quantity: number; at: number }> }
type Props = { storeId: string; userId: string; canEdit: boolean; onApplied: () => void }

const readDraft = (key: string): Draft | null => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null } catch { return null }
}

export default function InventoryModule({ storeId, userId, canEdit, onApplied }: Props) {
  const storageKey = `stylepro:inventory:${storeId}`
  const [draft, setDraft] = useState<Draft | null>(() => readDraft(storageKey))
  const load = useCallback(async () => {
    const [variants, products, locations] = await Promise.all([
      fetchAll<Variant>((from, to) => supabase.from('product_variants').select('id,product_id,sku,barcode,qr_token,size,color').eq('store_id', storeId).eq('active', true).order('id').range(from, to)),
      fetchAll<{ id: string; name: string }>((from, to) => supabase.from('products').select('id,name').eq('store_id', storeId).order('id').range(from, to)),
      supabase.from('stock_locations').select('id,name').eq('store_id', storeId).order('name'),
    ])
    if (locations.error) throw locations.error
    return { variants, names: new Map(products.map(product => [product.id, product.name])), locations: (locations.data ?? []) as Location[] }
  }, [storeId])
  const { data, loading, error, setError, reload } = useFeatureData(load, { variants: [] as Variant[], names: new Map<string, string>(), locations: [] as Location[] })
  const [chosenLocation, setChosenLocation] = useState('')
  const [query, setQuery] = useState('')
  const [scanned, setScanned] = useState('')
  const [review, setReview] = useState<Movement[] | null>(null)
  const [zeroMissing, setZeroMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const locationId = chosenLocation || data.locations.find(location => /boutique/i.test(location.name))?.id || data.locations[0]?.id || ''
  const describe = (variant: Variant) => [variant.sku, variant.size, variant.color].filter(Boolean).join(' · ')
  const nameOf = (variant: Variant) => data.names.get(variant.product_id) ?? 'Article sans nom'

  function keep(next: Draft | null) {
    setDraft(next)
    setReview(null)
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next))
      else localStorage.removeItem(storageKey)
    } catch { setError('Cet appareil ne peut pas garder le comptage. Libérez de l’espace avant de continuer.') }
  }
  function count(variantId: string, quantity: number) {
    if (!draft || !Number.isSafeInteger(quantity) || quantity < 0) return
    keep({ ...draft, counts: { ...draft.counts, [variantId]: { quantity, at: Date.now() + draft.clockOffset } } })
  }
  function forget(variantId: string) {
    if (!draft) return
    const counts = { ...draft.counts }
    delete counts[variantId]
    keep({ ...draft, counts })
  }
  async function start() {
    setBusy(true); setNotice(''); setError('')
    // Counts are compared with sales by time, so a device with a wrong clock must be corrected.
    const { data: now } = await supabase.rpc('get_server_time')
    keep({ id: crypto.randomUUID().slice(0, 8), locationId, clockOffset: now ? new Date(now as string).getTime() - Date.now() : 0, counts: {} })
    setBusy(false)
    window.setTimeout(() => input.current?.focus(), 0)
  }
  function scan() {
    const code = query.trim().toLowerCase()
    if (!code || !draft) return
    const variant = data.variants.find(item => [item.sku, item.barcode, item.qr_token].some(value => value?.trim().toLowerCase() === code)) ?? (matches.length === 1 ? matches[0] : undefined)
    if (!variant) { setError('Aucun article ne correspond à ce code.'); setScanned(''); return }
    const quantity = (draft.counts[variant.id]?.quantity ?? 0) + 1
    count(variant.id, quantity)
    setError(''); setQuery('')
    setScanned(`${nameOf(variant)} · ${describe(variant)} : ${quantity}`)
  }

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = words.length ? data.variants.filter(variant => words.every(word => [nameOf(variant), variant.sku, variant.barcode, variant.size, variant.color].join(' ').toLowerCase().includes(word))).slice(0, 8) : []
  const counted = useMemo(() => Object.entries(draft?.counts ?? {}).sort((a, b) => b[1].at - a[1].at)
    .flatMap(([id, value]) => { const variant = data.variants.find(item => item.id === id); return variant ? [{ variant, ...value }] : [] }), [draft, data.variants])

  /** Stock at the very moment an article was counted: what is sold afterwards must not be corrected twice. */
  const gaps = useMemo(() => {
    if (!review || !draft) return []
    const byVariant = new Map<string, Movement[]>()
    for (const movement of review) byVariant.set(movement.variant_id, [...byVariant.get(movement.variant_id) ?? [], movement])
    return data.variants.flatMap(variant => {
      const entry = draft.counts[variant.id]
      const expected = (byVariant.get(variant.id) ?? []).filter(movement => !entry || new Date(movement.created_at).getTime() <= entry.at).reduce((sum, movement) => sum + Number(movement.quantity_delta), 0)
      const delta = (entry?.quantity ?? 0) - expected
      return delta ? [{ variant, expected, delta, missing: !entry }] : []
    })
  }, [review, draft, data.variants])
  const corrections = gaps.filter(gap => !gap.missing || zeroMissing)
  const uncounted = gaps.filter(gap => gap.missing)

  async function readMovements(location: string) {
    return fetchAll<Movement>((from, to) => supabase.from('stock_movements').select('id,variant_id,quantity_delta,reason,created_at').eq('store_id', storeId).eq('location_id', location).order('id').range(from, to))
  }
  async function verify() {
    if (!draft) return
    setBusy(true); setError(''); setNotice(''); setZeroMissing(false)
    try {
      const movements = await readMovements(draft.locationId)
      // The corrections went through but the answer was lost: applying them again would double them.
      if (movements.some(movement => movement.reason === `Inventaire complet ${draft.id}`)) { finish('Cet inventaire était déjà enregistré.'); return }
      setReview(movements)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Impossible de lire le stock.') }
    finally { setBusy(false) }
  }
  function finish(text: string) {
    keep(null); setNotice(text); setScanned(''); onApplied()
  }
  async function apply() {
    if (!draft || busy) return
    if (!corrections.length) { finish('Inventaire terminé : aucun écart.'); return }
    if (!window.confirm(uiText(`Corriger le stock de ${corrections.length} article(s) ?`))) return
    setBusy(true); setError('')
    const { error: saveError } = await supabase.from('stock_movements').insert(corrections.map(gap => ({
      store_id: storeId, variant_id: gap.variant.id, location_id: draft.locationId, movement_type: 'adjustment', quantity_delta: gap.delta, reason: `Inventaire complet ${draft.id}`, created_by: userId,
    })))
    setBusy(false)
    if (saveError) { setReview(null); setError(`${saveError.message} — Vérifiez à nouveau les écarts avant de réessayer.`) }
    else finish(`Inventaire enregistré : ${corrections.length} article(s) corrigé(s).`)
  }

  return <section className="panel fp">
    <div className="panel-heading"><div className="panel-title"><ClipboardList size={22} /><div><h2>Inventaire complet</h2><p>Comptez tout un emplacement, à votre rythme. Le comptage reste sur cet appareil jusqu’à la validation.</p></div></div></div>
    {error && <p className="fp-note is-bad" role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}
    {!draft ? <div className="fp-form">
      <label className="field">Emplacement à compter<select value={locationId} onChange={event => setChosenLocation(event.target.value)}>{data.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <div className="fp-actions"><button type="button" className="primary-button" disabled={!canEdit || busy || loading || !locationId} onClick={() => void start()}><ClipboardCheck size={16} /> Commencer un inventaire</button>
        {error && <button type="button" className="secondary-button" onClick={() => void reload()}>Réessayer</button>}</div>
    </div> : <>
      <div className="fp-kpis">
        <div><span>Emplacement</span><strong>{data.locations.find(location => location.id === draft.locationId)?.name ?? '—'}</strong></div>
        <div><span>Références comptées</span><strong>{counted.length} / {data.variants.length}</strong></div>
        <div><span>Pièces comptées</span><strong>{counted.reduce((sum, row) => sum + row.quantity, 0)}</strong></div>
      </div>
      <form className="fp-form" onSubmit={event => { event.preventDefault(); scan() }}>
        <label className="field">Scanner ou chercher un article<input ref={input} value={query} onChange={event => setQuery(event.target.value)} placeholder="Un scan ajoute une pièce" autoComplete="off" /></label>
        <div className="fp-actions"><button className="secondary-button" disabled={!query.trim()}><ScanBarcode size={16} /> Compter</button></div>
      </form>
      {scanned && <p className="fp-note is-ok" role="status">{scanned}</p>}
      {matches.length > 0 && <div className="fp-lines">{matches.map(variant => <div key={variant.id}>
        <span><strong>{nameOf(variant)}</strong><small>{describe(variant)}</small></span>
        <button type="button" className="secondary-button" onClick={() => { count(variant.id, (draft.counts[variant.id]?.quantity ?? 0) + 1); setQuery('') }}><Plus size={15} /> Compter</button>
      </div>)}</div>}
      {!review && counted.length > 0 && <div className="fp-lines">{counted.slice(0, 60).map(({ variant, quantity }) => <div key={variant.id}>
        <span><strong>{nameOf(variant)}</strong><small>{describe(variant)}</small></span>
        <span className="fp-actions">
          <button type="button" className="icon-button" aria-label="Diminuer la quantité" disabled={quantity < 1} onClick={() => count(variant.id, quantity - 1)}><Minus size={15} /></button>
          <input className="fp-count" type="number" min="0" step="1" inputMode="numeric" aria-label="Quantité comptée" value={quantity} onChange={event => count(variant.id, Number(event.target.value))} />
          <button type="button" className="icon-button" aria-label="Augmenter la quantité" onClick={() => count(variant.id, quantity + 1)}><Plus size={15} /></button>
          <button type="button" className="icon-button" aria-label="Retirer du comptage" onClick={() => forget(variant.id)}><Trash2 size={15} /></button>
        </span>
      </div>)}</div>}
      {!review && counted.length > 60 && <p>Les 60 derniers articles comptés sont affichés. Cherchez un article pour le retrouver.</p>}
      {review && <>
        {corrections.length ? <div className="table-wrap"><table>
          <thead><tr><th>Article</th><th>Stock prévu</th><th>Compté</th><th>Écart</th></tr></thead>
          <tbody>{corrections.slice(0, 200).map(gap => <tr key={gap.variant.id}>
            <td><strong>{nameOf(gap.variant)}</strong><small>{describe(gap.variant)}</small></td><td>{gap.expected}</td>
            <td>{gap.expected + gap.delta}</td>
            <td><span className={`fp-tag ${gap.delta < 0 ? 'is-bad' : 'is-warn'}`}><bdi>{gap.delta > 0 ? '+' : ''}{gap.delta}</bdi></span></td>
          </tr>)}</tbody>
        </table></div> : <p className="fp-note is-ok">Aucun écart sur les articles comptés.</p>}
        {uncounted.length > 0 && <label className="fp-check"><input type="checkbox" checked={zeroMissing} onChange={event => setZeroMissing(event.target.checked)} /><span><strong>Mettre à zéro les articles non comptés ({uncounted.length})</strong><small>À cocher seulement si vous avez compté tout l’emplacement.</small></span></label>}
      </>}
      <div className="fp-actions">
        {review
          ? <><button type="button" className="primary-button" disabled={busy || !canEdit} onClick={() => void apply()}>{busy ? 'Enregistrement…' : 'Valider l’inventaire'}</button><button type="button" className="secondary-button" onClick={() => setReview(null)}>Continuer à compter</button></>
          : <button type="button" className="primary-button" disabled={busy || loading || !counted.length} onClick={() => void verify()}>{busy ? 'Vérification…' : 'Voir les écarts'}</button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => { if (window.confirm(uiText('Abandonner cet inventaire ? Le comptage sera effacé.'))) keep(null) }}>Abandonner</button>
      </div>
    </>}
  </section>
}
