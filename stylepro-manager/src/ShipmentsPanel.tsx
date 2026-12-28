import { useCallback, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Banknote, PackageCheck, Printer, RefreshCw, Send, X } from 'lucide-react'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import { printTable } from './lib/printPreview'
import { featureError } from './lib/featureErrors'
import { CARRIERS, callCarrier } from './lib/carriers'
import type { CarrierId } from './lib/carriers'
import { useFeatureData } from './useFeatureData'
import './feature-panels.css'

type Delivery = { id: string; delivery_number: number | string; status: string; recipient_name: string | null; recipient_phone: string | null; delivery_address: string | null; notes: string | null; created_at: string }
type Item = { delivery_id: string; quantity: number; unit_price: number }
type Shipment = {
  delivery_id: string; carrier: CarrierId; tracking_number: string | null; status: string; raw_status: string | null; cod_amount: number; carrier_fee: number; return_fee: number
  collected_amount: number | null; collected_at: string | null; label_url: string | null
}
type Props = { storeId: string; storeName: string; canEdit: boolean; refreshKey: unknown; currency?: string }

const STATUS: Record<string, [label: string, tone: string]> = {
  preparing: ['En préparation', ''], shipped: ['En route', 'is-info'], delivered: ['Livré', 'is-ok'], returned: ['Retourné', 'is-bad'], cancelled: ['Annulé', ''],
}
const FILTERS = { open: 'À suivre', collect: 'À encaisser', done: 'Encaissés', returned: 'Retournés', all: 'Tous' }
const tariff = (notes: string | null) => /Livraison:\s*(\d{2})\s*-\s*([^|]+)\|\s*Tarif:\s*([0-9.]+)/i.exec(notes ?? '')

export default function ShipmentsPanel({ storeId, storeName, canEdit, refreshKey, currency = 'DZD' }: Props) {
  const load = useCallback(async () => {
    void refreshKey // Deliveries changed above: read everything again.
    const [shipments, deliveries, items, accounts] = await Promise.all([
      fetchAll<Shipment>((from, to) => supabase.from('delivery_shipments').select('delivery_id,carrier,tracking_number,status,raw_status,cod_amount,carrier_fee,return_fee,collected_amount,collected_at,label_url').eq('store_id', storeId).order('delivery_id').range(from, to)),
      fetchAll<Delivery>((from, to) => supabase.from('deliveries').select('id,delivery_number,status,recipient_name,recipient_phone,delivery_address,notes,created_at').eq('store_id', storeId).neq('status', 'draft').order('id').range(from, to)),
      fetchAll<Item>((from, to) => supabase.from('delivery_items').select('id,delivery_id,quantity,unit_price').eq('store_id', storeId).order('id').range(from, to)),
      supabase.rpc('list_carrier_accounts', { p_store_id: storeId }),
    ])
    if (accounts.error) throw accounts.error
    return { shipments, deliveries, items, connected: ((accounts.data ?? []) as { carrier: CarrierId }[]).map(account => account.carrier) }
  }, [storeId, refreshKey])
  const { data, loading, missing, error, setError, reload } = useFeatureData(load, { shipments: [] as Shipment[], deliveries: [] as Delivery[], items: [] as Item[], connected: [] as CarrierId[] })
  const [filter, setFilter] = useState<keyof typeof FILTERS>('open')
  const [openId, setOpenId] = useState('')
  const [draft, setDraft] = useState({ carrier: 'own' as CarrierId, tracking: '', status: 'shipped', cod: '', fee: '', returnFee: '', commune: '' })
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const money = (value: number) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`

  const rows = useMemo(() => {
    const totals = new Map<string, number>()
    for (const item of data.items) totals.set(item.delivery_id, (totals.get(item.delivery_id) ?? 0) + item.quantity * Number(item.unit_price))
    const shipments = new Map(data.shipments.map(shipment => [shipment.delivery_id, shipment]))
    return data.deliveries.map(delivery => ({ delivery, shipment: shipments.get(delivery.id), expected: (totals.get(delivery.id) ?? 0) + Number(tariff(delivery.notes)?.[3] ?? 0) }))
      .sort((a, b) => b.delivery.created_at.localeCompare(a.delivery.created_at))
  }, [data])
  const followed = rows.flatMap(row => row.shipment ? [row.shipment] : [])
  const toCollect = followed.filter(item => item.status === 'delivered' && !item.collected_at)
  const collected = followed.filter(item => item.collected_at)
  const returned = followed.filter(item => item.status === 'returned')
  const closed = followed.filter(item => ['delivered', 'returned'].includes(item.status))
  const visible = rows.filter(({ delivery, shipment }) => filter === 'all' ? true
    : filter === 'collect' ? shipment?.status === 'delivered' && !shipment.collected_at
      : filter === 'done' ? Boolean(shipment?.collected_at)
        : filter === 'returned' ? shipment?.status === 'returned'
          : shipment ? ['preparing', 'shipped'].includes(shipment.status) : !['returned', 'failed'].includes(delivery.status)).slice(0, 100)
  const selected = rows.find(row => row.delivery.id === openId)
  const online = CARRIERS[draft.carrier].online && !selected?.shipment?.tracking_number && data.connected.includes(draft.carrier)

  function open(row: typeof rows[number]) {
    const { shipment } = row
    setOpenId(row.delivery.id); setError(''); setNotice('')
    setDraft({
      carrier: shipment?.carrier ?? data.connected[0] ?? 'own', tracking: shipment?.tracking_number ?? '', status: shipment?.status ?? 'shipped',
      cod: String(shipment?.cod_amount ?? row.expected), fee: shipment ? String(shipment.carrier_fee) : '', returnFee: shipment ? String(shipment.return_fee) : '',
      commune: (row.delivery.delivery_address ?? '').split(',')[0].trim(),
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!selected || busy) return
    const numbers = [draft.cod, draft.fee, draft.returnFee].map(value => Number(value || 0))
    if (numbers.some(value => !Number.isFinite(value) || value < 0)) { setError('Les montants doivent être positifs.'); return }
    setBusy('save'); setError('')
    try {
      const { error: saveError } = await supabase.from('delivery_shipments').upsert({
        delivery_id: selected.delivery.id, store_id: storeId, carrier: draft.carrier, tracking_number: draft.tracking.trim() || null,
        status: online ? 'preparing' : draft.status, cod_amount: numbers[0], carrier_fee: numbers[1], return_fee: numbers[2],
      }, { onConflict: 'delivery_id' })
      if (saveError) throw saveError
      if (online) {
        const result = await callCarrier({ action: 'create', store_id: storeId, delivery_id: selected.delivery.id, commune: draft.commune.trim() })
        setNotice(`Colis créé chez ${CARRIERS[draft.carrier].name} : ${result.tracking_number}`)
      } else setNotice('Suivi du colis enregistré.')
      setOpenId('')
      await reload()
    } catch (cause) { setError(featureError(cause, 'Enregistrement impossible.')) }
    finally { setBusy('') }
  }

  async function collect(shipment: Shipment) {
    setBusy(shipment.delivery_id); setError('')
    const { error: saveError } = await supabase.from('delivery_shipments').update({ collected_at: new Date().toISOString(), collected_amount: Math.max(0, Number(shipment.cod_amount) - Number(shipment.carrier_fee)) })
      .eq('store_id', storeId).eq('delivery_id', shipment.delivery_id)
    if (saveError) setError(featureError(saveError, 'Enregistrement impossible.'))
    else { setNotice('Encaissement enregistré.'); await reload() }
    setBusy('')
  }

  async function sync() {
    setBusy('sync'); setError(''); setNotice('')
    try {
      const result = await callCarrier({ action: 'sync', store_id: storeId })
      setNotice(`${result.updated ?? 0} colis mis à jour.`)
      if (result.errors?.length) setError(result.errors[0])
      await reload()
    } catch (cause) { setError(featureError(cause, 'Mise à jour impossible.')) }
    finally { setBusy('') }
  }

  function print() {
    const opened = printTable({
      title: 'Colis et encaissements', storeName, format: 'a4', subtitle: FILTERS[filter],
      columns: ['Bon', 'Client', 'Transporteur', 'Suivi', 'Statut du colis', `À encaisser (${currency})`],
      rows: visible.map(({ delivery, shipment, expected }) => [`BL-${delivery.delivery_number}`, delivery.recipient_name, shipment && CARRIERS[shipment.carrier].name, shipment?.tracking_number, shipment ? STATUS[shipment.status]?.[0] ?? shipment.status : 'Pas encore suivi', shipment?.collected_at ? 'Encaissé' : Number(shipment ? shipment.cod_amount : expected).toLocaleString('fr-DZ')]),
    })
    if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.')
  }

  return <section className="panel fp">
    <div className="panel-heading">
      <div className="panel-title"><Banknote size={22} /><div><h2>Colis et encaissements</h2><p>Où sont vos colis, et l’argent que les transporteurs vous doivent.</p></div></div>
      <div className="fp-actions">
        {canEdit && data.connected.length > 0 && <button type="button" className="secondary-button" onClick={() => void sync()} disabled={Boolean(busy)}><RefreshCw size={15} /> {busy === 'sync' ? 'Mise à jour…' : 'Mettre à jour les statuts'}</button>}
        <button type="button" className="secondary-button" onClick={print} disabled={!visible.length}><Printer size={15} /> Imprimer</button>
        <button type="button" className="secondary-button" onClick={() => void reload()} disabled={loading}><RefreshCw size={15} /> Actualiser</button>
      </div>
    </div>
    {error && <p className={missing ? 'fp-note' : 'fp-note is-bad'} role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}
    {!missing && <>
      <div className="fp-kpis">
        <div><span>À encaisser</span><strong>{money(toCollect.reduce((sum, item) => sum + Math.max(0, Number(item.cod_amount) - Number(item.carrier_fee)), 0))}</strong></div>
        <div><span>Déjà encaissé</span><strong>{money(collected.reduce((sum, item) => sum + Number(item.collected_amount ?? 0), 0))}</strong></div>
        <div><span>Coût des retours</span><strong>{money(returned.reduce((sum, item) => sum + Number(item.return_fee), 0))}</strong></div>
        <div><span>Taux de retour</span><strong>{closed.length ? `${Math.round(returned.length / closed.length * 100)} %` : '—'}</strong></div>
      </div>
      {selected && <form className="fp-form" onSubmit={event => void save(event)}>
        <h3>Colis du bon BL-{selected.delivery.delivery_number}</h3>
        <label className="field">Transporteur<select value={draft.carrier} disabled={Boolean(selected.shipment?.tracking_number && CARRIERS[selected.shipment.carrier].online)} onChange={event => setDraft({ ...draft, carrier: event.target.value as CarrierId })}>{Object.entries(CARRIERS).map(([key, carrier]) => <option key={key} value={key}>{carrier.name}</option>)}</select></label>
        <label className="field">Montant à encaisser<input type="number" min="0" step="0.01" value={draft.cod} onChange={event => setDraft({ ...draft, cod: event.target.value })} /></label>
        <label className="field">Frais du transporteur<input type="number" min="0" step="0.01" value={draft.fee} placeholder="0" onChange={event => setDraft({ ...draft, fee: event.target.value })} /></label>
        {online ? <label className="field">Commune du client<input required value={draft.commune} onChange={event => setDraft({ ...draft, commune: event.target.value })} placeholder="Ex. Bab Ezzouar" /></label> : <>
          <label className="field">Numéro de suivi<input value={draft.tracking} onChange={event => setDraft({ ...draft, tracking: event.target.value })} /></label>
          <label className="field">Statut du colis<select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>{Object.entries(STATUS).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}</select></label>
          {draft.status === 'returned' && <label className="field">Frais de retour<input type="number" min="0" step="0.01" value={draft.returnFee} placeholder="0" onChange={event => setDraft({ ...draft, returnFee: event.target.value })} /></label>}
        </>}
        <div className="fp-actions"><button className="primary-button" disabled={Boolean(busy)}>{busy === 'save' ? 'Enregistrement…' : online ? <><Send size={15} /> Créer le colis</> : 'Enregistrer'}</button><button type="button" className="icon-button" aria-label="Fermer" onClick={() => setOpenId('')}><X size={16} /></button></div>
        {draft.status === 'returned' && !online && <p>Pour remettre les articles en stock, enregistrez aussi le retour sur le bon de livraison.</p>}
      </form>}
      <div className="fp-actions" role="group" aria-label="Filtrer les colis">{(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map(key => <button type="button" key={key} className={filter === key ? 'primary-button' : 'secondary-button'} aria-pressed={filter === key} onClick={() => setFilter(key)}>{FILTERS[key]}</button>)}</div>
      {visible.length ? <div className="table-wrap"><table>
        <thead><tr><th>Bon</th><th>Client</th><th>Transporteur</th><th>Statut du colis</th><th>À encaisser</th><th>Actions</th></tr></thead>
        <tbody>{visible.map(row => { const { delivery, shipment } = row; const [name, tone] = shipment ? STATUS[shipment.status] ?? [shipment.status, ''] : ['Pas encore suivi', 'is-warn']; return <tr key={delivery.id}>
          <td><strong>BL-{delivery.delivery_number}</strong></td>
          <td>{delivery.recipient_name ?? '—'}<small>{tariff(delivery.notes)?.[2]?.trim()}</small></td>
          <td>{shipment ? CARRIERS[shipment.carrier].name : '—'}{shipment?.tracking_number && <small><bdi>{shipment.tracking_number}</bdi></small>}</td>
          <td><span className={`fp-tag ${tone}`}>{name}</span>{shipment?.raw_status && <small>{shipment.raw_status}</small>}</td>
          <td>{shipment?.collected_at ? <span className="fp-tag is-ok">Encaissé</span> : money(shipment ? Number(shipment.cod_amount) : row.expected)}</td>
          <td><div className="fp-actions">
            {canEdit && shipment?.status === 'delivered' && !shipment.collected_at && <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void collect(shipment)}><PackageCheck size={15} /> Argent reçu</button>}
            {canEdit && <button type="button" className="secondary-button" onClick={() => open(row)}>{shipment ? 'Modifier' : 'Suivre'}</button>}
            {shipment?.label_url && <a className="icon-button" href={shipment.label_url} target="_blank" rel="noreferrer" aria-label="Imprimer l’étiquette du colis"><Printer size={15} /></a>}
          </div></td>
        </tr> })}</tbody>
      </table></div> : !loading && <div className="empty-state"><Banknote size={28} /><p>Aucun colis dans cette liste.</p></div>}
    </>}
  </section>
}
