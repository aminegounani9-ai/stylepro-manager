import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, ChartNoAxesCombined, ClipboardList, ClipboardPen, Download, History, PackageSearch, Printer, RefreshCw, Search, X } from 'lucide-react'
import InventoryModule from './InventoryModule'
import StockInsightsModule from './StockInsightsModule'
import { supabase } from './lib/supabase'
import { downloadCsv } from './lib/csv'
import { getStableIdempotencyKey, operationFingerprint } from './lib/idempotency'
import { enqueueSyncOperation } from './lib/offlineDb'
import { fetchAll } from './lib/paging'
import { printTable } from './lib/printPreview'
import { MOVEMENT_LABELS, PLACE_LABELS, STOCK_LOCATIONS } from './lib/stock'
import type { StockLevels, StockPlace, StockVariant } from './lib/stock'
import './stock-module.css'

type Summary = { totalUnits: number; stockValue: number; lowStock: number; outOfStock: number; available: number }
type Props = {
  storeId: string; storeName: string; userId: string; currency: string; canEdit: boolean
  variants: StockVariant[]; products: { id: string; name: string }[]; stock: StockLevels; summary: Summary
  onReload: () => Promise<void>
}
type Tab = 'articles' | 'movements' | 'inventory' | 'analysis'
type Status = 'all' | 'low' | 'out' | 'available'
type Operation = 'in' | 'out' | 'adjustment' | 'transfer'
type Movement = { id: string; variant_id: string; location_id: string; movement_type: string; quantity_delta: number; reason: string | null; created_at: string }

const TABS: [Tab, string, typeof PackageSearch][] = [
  ['articles', 'Articles', PackageSearch], ['movements', 'Mouvements', ArrowLeftRight],
  ['inventory', 'Inventaire', ClipboardList], ['analysis', 'Analyse', ChartNoAxesCombined],
]
const OPERATIONS: [Operation, string, typeof PackageSearch][] = [
  ['in', 'Entrée', ArrowDownToLine], ['out', 'Sortie', ArrowUpFromLine], ['transfer', 'Transfert', ArrowLeftRight], ['adjustment', 'Corriger', ClipboardPen],
]
const OPERATION_HELP: Record<Operation, string> = {
  in: 'Ajoute des pièces reçues.', out: 'Retire des pièces perdues, abîmées ou données.',
  transfer: 'Déplace des pièces entre la boutique et la réserve.', adjustment: 'Indiquez la quantité que vous voyez en rayon : l’écart est calculé.',
}
const STATUS_LABELS: Record<Exclude<Status, 'all'>, string> = { available: 'Disponible', low: 'Stock faible', out: 'Rupture' }
const PAGE = 50
const HISTORY_PAGE = 100
const NO_STOCK = { boutique: 0, reserve: 0 }

export default function StockModule({ storeId, storeName, userId, currency, canEdit, variants, products, stock, summary, onReload }: Props) {
  const [tab, setTab] = useState<Tab>('articles')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Status>('all')
  const [shown, setShown] = useState(PAGE)

  const [operation, setOperation] = useState<Operation>('in')
  const [variantId, setVariantId] = useState('')
  const [picker, setPicker] = useState('')
  const [place, setPlace] = useState<StockPlace>('boutique')
  const [quantity, setQuantity] = useState('1')
  const [cost, setCost] = useState('')
  const [reason, setReason] = useState('')
  const pickerInput = useRef<HTMLInputElement>(null)
  const quantityInput = useRef<HTMLInputElement>(null)

  const [history, setHistory] = useState<Movement[]>([])
  const [historyMore, setHistoryMore] = useState(false)
  const [historyType, setHistoryType] = useState('all')

  const names = useMemo(() => new Map(products.map(product => [product.id, product.name])), [products])
  const byId = useMemo(() => new Map(variants.map(variant => [variant.id, variant])), [variants])
  const nameOf = (variant?: StockVariant) => (variant && names.get(variant.product_id)) || variant?.sku || 'Article inconnu'
  const describe = (variant?: StockVariant) => variant ? [variant.sku, variant.size, variant.color].filter(Boolean).join(' · ') : ''
  const levels = (id: string) => stock[id] ?? NO_STOCK
  const money = (value: number) => `${Number(value).toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`
  const statusOf = (variant: StockVariant): Exclude<Status, 'all'> => {
    const current = levels(variant.id).boutique
    return current <= 0 ? 'out' : current <= Number(variant.min_stock ?? 0) ? 'low' : 'available'
  }
  const matching = (query: string) => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return variants.filter(variant => {
      const text = [names.get(variant.product_id), variant.sku, variant.barcode, variant.size, variant.color].join(' ').toLowerCase()
      return words.every(word => text.includes(word))
    })
  }
  const visible = matching(search).filter(variant => filter === 'all' || statusOf(variant) === filter)
  const reserveUnits = variants.reduce((sum, variant) => sum + levels(variant.id).reserve, 0)
  const picked = byId.get(variantId)
  const suggestions = picker.trim() ? matching(picker).slice(0, 8) : []
  const target: StockPlace = place === 'boutique' ? 'reserve' : 'boutique'
  const visibleHistory = history.filter(movement => historyType === 'all' || movement.movement_type === historyType)

  const loadHistory = useCallback(async (from = 0) => {
    const { data, error: historyError } = await supabase.from('stock_movements')
      .select('id,variant_id,location_id,movement_type,quantity_delta,reason,created_at')
      .eq('store_id', storeId).order('created_at', { ascending: false }).order('id').range(from, from + HISTORY_PAGE - 1)
    if (historyError) { setError(historyError.message); return }
    const rows = (data ?? []) as Movement[]
    setHistory(current => from ? [...current, ...rows.filter(row => !current.some(item => item.id === row.id))] : rows)
    setHistoryMore(rows.length === HISTORY_PAGE)
  }, [storeId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The history is read when its tab opens.
    if (tab === 'movements') void loadHistory()
  }, [tab, loadHistory])

  async function refresh() {
    setBusy(true); setError('')
    try { await Promise.all([onReload(), tab === 'movements' ? loadHistory() : undefined]) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Impossible de lire le stock.') }
    finally { setBusy(false) }
  }

  function pick(id: string) {
    setVariantId(id); setPicker(''); setError(''); setNotice('')
    window.setTimeout(() => { quantityInput.current?.focus(); quantityInput.current?.select() }, 0)
  }
  function pickCode() {
    const code = picker.trim().toLowerCase()
    if (!code) return
    const found = variants.find(variant => [variant.sku, variant.barcode, variant.qr_token].some(value => value?.trim().toLowerCase() === code)) ?? (suggestions.length === 1 ? suggestions[0] : undefined)
    if (found) pick(found.id)
    else if (!suggestions.length) setError('Aucun article ne correspond à ce code.')
  }
  function begin(next: Operation, id = '', from: StockPlace = next === 'transfer' ? 'reserve' : 'boutique') {
    setTab('movements'); setOperation(next); setPlace(from); setQuantity(next === 'adjustment' ? '' : '1'); setCost(''); setReason(''); setError(''); setNotice(''); setPicker('')
    setVariantId(id)
    window.setTimeout(() => (id ? quantityInput : pickerInput).current?.focus(), 0)
  }

  async function saveMovement(value: number) {
    // A sale may have gone through since the page was opened: compare with the stock of this very moment.
    const movements = await fetchAll<{ quantity_delta: number }>((from, to) => supabase.from('stock_movements').select('id,quantity_delta')
      .eq('store_id', storeId).eq('variant_id', variantId).eq('location_id', STOCK_LOCATIONS[place]).order('id').range(from, to))
    const current = movements.reduce((total, movement) => total + Number(movement.quantity_delta), 0)
    const delta = operation === 'in' ? value : operation === 'out' ? -value : value - current
    if (current + delta < 0) throw new Error(`Stock insuffisant. Disponible : ${current}`)
    if (operation === 'adjustment' && delta === 0) throw new Error('Le stock est déjà correct.')
    const unitCost = operation === 'in' && cost.trim() ? Number(cost) : null
    if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost < 0)) throw new Error('Prix d’achat invalide.')
    const { error: insertError } = await supabase.from('stock_movements').insert({
      store_id: storeId, variant_id: variantId, location_id: STOCK_LOCATIONS[place],
      movement_type: operation === 'in' ? 'purchase' : operation === 'out' ? 'damage' : 'adjustment',
      quantity_delta: delta, unit_cost: unitCost, reason: reason.trim() || 'Mouvement manuel', created_by: userId,
    })
    if (insertError) throw insertError
    return 'Mouvement enregistré.'
  }

  async function saveTransfer(value: number) {
    const available = levels(variantId)[place]
    if (value > available) throw new Error(`Stock insuffisant. Disponible : ${available}`)
    const payload = { variant_id: variantId, from_location_id: STOCK_LOCATIONS[place], to_location_id: STOCK_LOCATIONS[target], quantity: value, reason: reason.trim() || 'Transfert interne' }
    if (!navigator.onLine) {
      const key = crypto.randomUUID()
      await enqueueSyncOperation({
        idempotency_key: key, dedupe_key: `stock-transfer:${operationFingerprint(payload)}`, store_id: storeId,
        table_name: 'stock_movements', record_id: key, operation: 'upsert', payload,
      })
      return 'Transfert sauvegardé localement. Il sera exécuté à la reconnexion.'
    }
    const { error: transferError } = await supabase.rpc('transfer_stock_idempotent', {
      p_store_id: storeId, p_variant_id: variantId, p_from_location_id: payload.from_location_id, p_to_location_id: payload.to_location_id,
      p_quantity: value, p_reason: payload.reason, p_idempotency_key: getStableIdempotencyKey(`stock-transfer:${storeId}`, payload),
    })
    if (transferError) throw transferError
    localStorage.removeItem(`stylepro:idempotency:stock-transfer:${storeId}:${operationFingerprint(payload)}`)
    return 'Transfert de stock effectué avec succès.'
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!picked) { setError('Veuillez sélectionner un article.'); return }
    const value = Number(quantity)
    if (!quantity.trim() || !Number.isInteger(value) || value < (operation === 'adjustment' ? 0 : 1)) {
      setError(operation === 'adjustment' ? 'La quantité réelle doit être un entier positif ou zéro.' : 'La quantité doit être un entier strictement positif.')
      return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const done = operation === 'transfer' ? await saveTransfer(value) : await saveMovement(value)
      setNotice(done); setVariantId(''); setQuantity(operation === 'adjustment' ? '' : '1'); setCost(''); setReason('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (cause as { message?: string })?.message ?? 'Erreur de mouvement.')
      setBusy(false)
      return
    }
    // The movement is saved: a failed refresh must not read as a failed movement.
    try { await Promise.all([onReload(), loadHistory()]) } catch (cause) { console.warn('Stock non actualisé.', cause) }
    setBusy(false)
    pickerInput.current?.focus()
  }

  const popupBlocked = (opened: boolean) => { if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.') }
  const filterLabel = filter === 'all' ? 'Tous les articles' : STATUS_LABELS[filter]
  const stockRows = () => visible.map(variant => {
    const { boutique, reserve } = levels(variant.id)
    return [nameOf(variant), variant.sku, [variant.size, variant.color].filter(Boolean).join(' / '), Number(variant.sale_price), boutique, reserve, boutique + reserve, Number(variant.min_stock ?? 0), STATUS_LABELS[statusOf(variant)]]
  })
  const printStock = () => popupBlocked(printTable({
    title: 'État du stock', storeName, subtitle: [filterLabel, search.trim()].filter(Boolean).join(' · '), format: 'a4',
    summary: [
      ['Références', visible.length], ['Pièces en boutique', visible.reduce((sum, variant) => sum + levels(variant.id).boutique, 0)],
      ['Pièces en réserve', visible.reduce((sum, variant) => sum + levels(variant.id).reserve, 0)],
      ['Valeur au coût d’achat', money(visible.reduce((sum, variant) => sum + (levels(variant.id).boutique + levels(variant.id).reserve) * Number(variant.purchase_cost), 0))],
    ],
    columns: ['Article', 'SKU', 'Variante', `Prix de vente (${currency})`, 'Boutique', 'Réserve', 'Total', 'Minimum', 'Statut'],
    rows: stockRows().map(row => row.map((cell, index) => index === 3 ? Number(cell).toLocaleString('fr-DZ') : cell)),
  }))
  const exportStock = () => downloadCsv('stock', [['Article', 'SKU', 'Code-barres', 'Variante', 'Prix de vente', 'Boutique', 'Réserve', 'Total', 'Minimum', 'Statut'],
    ...stockRows().map((row, index) => [row[0], row[1], visible[index].barcode ?? '', ...row.slice(2)])])
  const historyRows = () => visibleHistory.map(movement => {
    const variant = byId.get(movement.variant_id)
    return [new Date(movement.created_at).toLocaleString('fr-DZ', { dateStyle: 'short', timeStyle: 'short' }), nameOf(variant), describe(variant), MOVEMENT_LABELS[movement.movement_type] ?? movement.movement_type, placeOf(movement), Number(movement.quantity_delta), movement.reason ?? '']
  })
  const placeOf = (movement: Movement) => (Object.keys(STOCK_LOCATIONS) as StockPlace[]).filter(key => STOCK_LOCATIONS[key] === movement.location_id).map(key => PLACE_LABELS[key])[0] ?? '—'
  const HISTORY_COLUMNS = ['Date', 'Article', 'Référence', 'Type', 'Emplacement', 'Variation', 'Motif']
  const printHistory = () => popupBlocked(printTable({
    title: 'Mouvements de stock', storeName, format: 'a4', subtitle: historyType === 'all' ? 'Tous les mouvements' : MOVEMENT_LABELS[historyType],
    summary: [['Mouvements', visibleHistory.length], ['Pièces entrées', visibleHistory.reduce((sum, row) => sum + Math.max(0, Number(row.quantity_delta)), 0)], ['Pièces sorties', visibleHistory.reduce((sum, row) => sum + Math.max(0, -Number(row.quantity_delta)), 0)]],
    columns: HISTORY_COLUMNS, rows: historyRows().map(row => row.map((cell, index) => index === 5 && Number(cell) > 0 ? `+${cell}` : cell)),
  }))
  const printCountSheet = () => popupBlocked(printTable({
    title: 'Feuille de comptage', storeName, format: 'a4', subtitle: 'À remplir à la main pendant l’inventaire',
    columns: ['Article', 'Référence', 'Code-barres', 'Boutique comptée', 'Réserve comptée'],
    rows: [...variants].sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.sku.localeCompare(b.sku)).map(variant => [nameOf(variant), describe(variant), variant.barcode, '……………', '……………']),
  }))

  return <section className="stock-module">
    <header className="panel sm-head">
      <div className="sm-title">
        <div><h2>Stock</h2><p>Quantités calculées depuis les mouvements enregistrés.</p></div>
        <button type="button" className="secondary-button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={16} /> Actualiser</button>
      </div>
      <div className="sm-tabs" role="group" aria-label="Sections du stock">
        {TABS.map(([key, label, Icon]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setError(''); setNotice('') }}><Icon size={17} /> {label}</button>)}
      </div>
    </header>

    {error && <p className="fp-note is-bad" role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}

    {tab === 'articles' && <section className="panel">
      <div className="sm-kpis">
        <div><span>Pièces en boutique</span><strong>{summary.totalUnits.toLocaleString('fr-DZ')}</strong></div>
        <div><span>Pièces en réserve</span><strong>{reserveUnits.toLocaleString('fr-DZ')}</strong></div>
        <div><span>Valeur du stock boutique</span><strong>{money(summary.stockValue)}</strong></div>
        <button type="button" className="is-warn" onClick={() => { setFilter('low'); setSearch(''); setShown(PAGE) }}><span>Stock faible en boutique</span><strong>{summary.lowStock}</strong></button>
        <button type="button" className="is-bad" onClick={() => { setFilter('out'); setSearch(''); setShown(PAGE) }}><span>Rupture en boutique</span><strong>{summary.outOfStock}</strong></button>
      </div>
      <div className="sm-toolbar">
        <label className="sm-search"><Search size={17} /><input type="search" value={search} onChange={event => { setSearch(event.target.value); setShown(PAGE) }} placeholder="Rechercher ou scanner un article" aria-label="Rechercher dans le stock" /></label>
        <select value={filter} onChange={event => { setFilter(event.target.value as Status); setShown(PAGE) }} aria-label="Filtrer le stock">
          <option value="all">Tous les articles</option><option value="available">Disponibles</option><option value="low">Stock faible</option><option value="out">En rupture</option>
        </select>
        <button type="button" className="secondary-button" onClick={printStock} disabled={!visible.length}><Printer size={16} /> Imprimer</button>
        <button type="button" className="secondary-button" onClick={exportStock} disabled={!visible.length}><Download size={16} /> CSV</button>
      </div>
      <p className="sm-count">{visible.length} référence(s)</p>
      {visible.length ? <div className="table-wrap"><table>
        <thead><tr><th>Article</th><th>Prix de vente</th><th>Coût d’achat</th><th>Boutique</th><th>Réserve</th><th>Total</th><th>Minimum</th><th>Statut</th>{canEdit && <th>Actions</th>}</tr></thead>
        <tbody>{visible.slice(0, shown).map(variant => {
          const { boutique, reserve } = levels(variant.id)
          const status = statusOf(variant)
          return <tr key={variant.id}>
            <td><div className="sm-article"><strong>{nameOf(variant)}</strong><small>{describe(variant)}</small>{variant.barcode && <small><bdi>{variant.barcode}</bdi></small>}</div></td>
            <td>{money(variant.sale_price)}</td><td>{money(variant.purchase_cost)}</td>
            <td><strong>{boutique}</strong></td><td>{reserve}</td><td>{boutique + reserve}</td><td>{Number(variant.min_stock ?? 0)}</td>
            <td><span className={`fp-tag ${status === 'out' ? 'is-bad' : status === 'low' ? 'is-warn' : 'is-ok'}`}>{STATUS_LABELS[status]}</span></td>
            {canEdit && <td><div className="fp-actions">
              <button type="button" className="secondary-button" onClick={() => begin('in', variant.id)}><ArrowDownToLine size={15} /> Entrée</button>
              <button type="button" className="secondary-button" disabled={boutique + reserve <= 0} onClick={() => begin('transfer', variant.id, reserve > 0 ? 'reserve' : 'boutique')}><ArrowLeftRight size={15} /> Transfert</button>
            </div></td>}
          </tr>
        })}</tbody>
      </table></div> : <div className="empty-state"><PackageSearch size={28} /><p>Aucun article ne correspond aux filtres.</p></div>}
      {visible.length > shown && <button type="button" className="secondary-button sm-more" onClick={() => setShown(count => count + PAGE)}>Afficher plus d’articles</button>}
    </section>}

    {tab === 'movements' && <>
      <section className="panel">
        <div className="sm-operations" role="group" aria-label="Type de mouvement">
          {OPERATIONS.map(([key, label, Icon]) => <button type="button" key={key} aria-pressed={operation === key} onClick={() => begin(key, variantId)}><Icon size={18} /> {label}</button>)}
        </div>
        <p className="sm-help">{OPERATION_HELP[operation]}</p>
        <form className="sm-form" onSubmit={event => void submit(event)}>
          <div className="sm-picker">
            {picked ? <div className="sm-picked">
              <div className="sm-article"><strong>{nameOf(picked)}</strong><small>{describe(picked)}</small></div>
              <span>Boutique : <strong>{levels(picked.id).boutique}</strong></span><span>Réserve : <strong>{levels(picked.id).reserve}</strong></span>
              <button type="button" className="icon-button" aria-label="Changer d’article" onClick={() => { setVariantId(''); window.setTimeout(() => pickerInput.current?.focus(), 0) }}><X size={16} /></button>
            </div> : <>
              <label className="field">Article<input ref={pickerInput} value={picker} autoComplete="off" onChange={event => { setPicker(event.target.value); setError('') }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); pickCode() } }} placeholder="Scannez le code ou tapez le nom" /></label>
              {suggestions.length > 0 && <div className="sm-suggestions">{suggestions.map(variant => <button type="button" key={variant.id} onClick={() => pick(variant.id)}>
                <span className="sm-article"><strong>{nameOf(variant)}</strong><small>{describe(variant)}</small></span>
                <small>Boutique {levels(variant.id).boutique} · Réserve {levels(variant.id).reserve}</small>
              </button>)}</div>}
            </>}
          </div>
          <label className="field">{operation === 'transfer' ? 'Trajet' : 'Emplacement'}<select value={place} onChange={event => setPlace(event.target.value as StockPlace)}>
            {operation === 'transfer' ? <><option value="reserve">Réserve vers boutique</option><option value="boutique">Boutique vers réserve</option></> : <><option value="boutique">Boutique</option><option value="reserve">Réserve</option></>}
          </select></label>
          <label className="field">{operation === 'adjustment' ? 'Quantité réelle' : 'Quantité'}<input ref={quantityInput} type="number" inputMode="numeric" min={operation === 'adjustment' ? 0 : 1} step="1" required value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
          {operation === 'in' && <label className="field">Coût unitaire (facultatif)<input type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={event => setCost(event.target.value)} /></label>}
          <label className="field">Motif (facultatif)<input value={reason} onChange={event => setReason(event.target.value)} placeholder="Réception, casse, inventaire…" /></label>
          <button className="primary-button" disabled={busy || !picked}>{busy ? 'Enregistrement…' : operation === 'transfer' ? 'Transférer' : 'Enregistrer'}</button>
        </form>
      </section>
      <section className="panel">
        <div className="sm-toolbar">
          <h3><History size={18} /> Historique des mouvements</h3>
          <select value={historyType} onChange={event => setHistoryType(event.target.value)} aria-label="Filtrer les mouvements">
            <option value="all">Tous les mouvements</option>
            {[...new Set(history.map(movement => movement.movement_type))].map(type => <option key={type} value={type}>{MOVEMENT_LABELS[type] ?? type}</option>)}
          </select>
          <button type="button" className="secondary-button" onClick={printHistory} disabled={!visibleHistory.length}><Printer size={16} /> Imprimer</button>
          <button type="button" className="secondary-button" onClick={() => downloadCsv('mouvements-stock', [HISTORY_COLUMNS, ...historyRows()])} disabled={!visibleHistory.length}><Download size={16} /> CSV</button>
        </div>
        {visibleHistory.length ? <div className="table-wrap"><table>
          <thead><tr><th>Article</th><th>Type</th><th>Variation</th><th>Emplacement</th><th>Motif</th><th>Date</th></tr></thead>
          <tbody>{visibleHistory.map(movement => { const variant = byId.get(movement.variant_id); const delta = Number(movement.quantity_delta); return <tr key={movement.id}>
            <td><div className="sm-article"><strong>{nameOf(variant)}</strong><small>{describe(variant)}</small></div></td>
            <td>{MOVEMENT_LABELS[movement.movement_type] ?? movement.movement_type}</td>
            <td><span className={`fp-tag ${delta < 0 ? 'is-bad' : 'is-ok'}`}><bdi>{delta > 0 ? '+' : ''}{delta}</bdi></span></td>
            <td>{placeOf(movement)}</td><td>{movement.reason || '—'}</td>
            <td>{new Date(movement.created_at).toLocaleString('fr-DZ', { dateStyle: 'short', timeStyle: 'short' })}</td>
          </tr> })}</tbody>
        </table></div> : <div className="empty-state"><History size={28} /><p>Aucun mouvement enregistré.</p></div>}
        {historyMore && <button type="button" className="secondary-button sm-more" onClick={() => void loadHistory(history.length)}>Charger les mouvements plus anciens</button>}
      </section>
    </>}

    {tab === 'inventory' && <>
      <div className="sm-shortcuts">
        <button type="button" className="secondary-button" onClick={printCountSheet} disabled={!variants.length}><Printer size={16} /> Imprimer une feuille de comptage</button>
        {canEdit && <button type="button" className="secondary-button" onClick={() => begin('adjustment')}><ClipboardPen size={16} /> Corriger un seul article</button>}
      </div>
      <InventoryModule storeId={storeId} userId={userId} canEdit={canEdit} onApplied={() => void onReload().catch(cause => setError(cause instanceof Error ? cause.message : 'Impossible de lire le stock.'))} />
    </>}

    {tab === 'analysis' && <StockInsightsModule storeId={storeId} storeName={storeName} currency={currency} />}
  </section>
}
