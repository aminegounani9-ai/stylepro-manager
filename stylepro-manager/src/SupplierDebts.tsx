import { useCallback, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Landmark, Printer, RefreshCw, Trash2, X } from 'lucide-react'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import { printTable } from './lib/printPreview'
import { featureError } from './lib/featureErrors'
import { openCashSession } from './lib/cashSession'
import { uiText } from './i18n/translate'
import { useFeatureData } from './useFeatureData'
import './feature-panels.css'

type Order = { id: string; order_number: string; status: string; total: number; due_date: string | null; order_date: string; supplier_id: string | null }
type Payment = { id: string; purchase_order_id: string; amount: number; method: string; reference: string | null; created_at: string }
type Props = { storeId: string; storeName: string; userId: string; currency: string; canCancel: boolean; refreshKey: unknown }

const METHODS: Record<string, string> = { cashbox: 'Espèces du tiroir', cash: 'Autres espèces', transfer: 'Virement', check: 'Chèque', other: 'Autre' }
const today = () => new Date().toISOString().slice(0, 10)

export default function SupplierDebts({ storeId, storeName, userId, currency, canCancel, refreshKey }: Props) {
  const load = useCallback(async () => {
    void refreshKey // The purchases list above changed: orders must be read again.
    const [orders, payments, suppliers] = await Promise.all([
      fetchAll<Order>((from, to) => supabase.from('purchase_orders').select('id,order_number,status,total,due_date,order_date,supplier_id')
        .eq('store_id', storeId).in('status', ['ordered', 'part_received', 'received']).order('id').range(from, to)),
      fetchAll<Payment>((from, to) => supabase.from('supplier_payments').select('id,purchase_order_id,amount,method,reference,created_at').eq('store_id', storeId).order('id').range(from, to)),
      fetchAll<{ id: string; name: string }>((from, to) => supabase.from('suppliers').select('id,name').eq('store_id', storeId).order('id').range(from, to)),
    ])
    return { orders, payments, names: Object.fromEntries(suppliers.map(supplier => [supplier.id, supplier.name])) }
  }, [storeId, refreshKey])
  const { data, loading, missing, error, setError, reload } = useFeatureData(load, { orders: [] as Order[], payments: [] as Payment[], names: {} as Record<string, string> })
  const [openId, setOpenId] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [showPaid, setShowPaid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const requestKey = useRef('')
  const money = (value: number) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`

  const rows = useMemo(() => {
    const paid = new Map<string, number>()
    for (const payment of data.payments) paid.set(payment.purchase_order_id, (paid.get(payment.purchase_order_id) ?? 0) + Number(payment.amount))
    return data.orders.map(order => {
      const remaining = Math.max(0, Math.round((Number(order.total) - (paid.get(order.id) ?? 0)) * 100) / 100)
      return { ...order, supplier: data.names[order.supplier_id ?? ''] ?? 'Fournisseur non renseigné', paid: paid.get(order.id) ?? 0, remaining, late: remaining > 0 && Boolean(order.due_date) && order.due_date! < today() }
    }).sort((a, b) => Number(b.late) - Number(a.late) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || b.order_date.localeCompare(a.order_date))
  }, [data])
  const due = rows.filter(row => row.remaining > 0)
  const bySupplier = [...due.reduce((map, row) => map.set(row.supplier, (map.get(row.supplier) ?? 0) + row.remaining), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
  const visible = showPaid ? rows : due
  const selected = rows.find(row => row.id === openId)

  function print() {
    const opened = printTable({
      title: 'Dettes fournisseurs', storeName, format: 'a4',
      summary: [['Total à payer', money(due.reduce((sum, row) => sum + row.remaining, 0))], ['Échéance dépassée', money(due.filter(row => row.late).reduce((sum, row) => sum + row.remaining, 0))]],
      columns: ['Fournisseur', 'Bon', 'Échéance', `Total (${currency})`, `Payé (${currency})`, `Reste dû (${currency})`, 'Statut'],
      rows: visible.map(row => [row.supplier, row.order_number, row.due_date && new Date(row.due_date).toLocaleDateString('fr-DZ'), Number(row.total).toLocaleString('fr-DZ'), row.paid.toLocaleString('fr-DZ'), row.remaining.toLocaleString('fr-DZ'), row.late ? 'En retard' : row.remaining > 0 ? 'En cours' : 'Payé']),
    })
    if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.')
  }

  async function pay(event: FormEvent) {
    event.preventDefault()
    if (!selected || busy) return
    const value = amount.trim() ? Number(amount) : selected.remaining
    if (!Number.isFinite(value) || value <= 0 || value > selected.remaining) { setError('Le paiement doit être positif et ne pas dépasser le reste dû.'); return }
    setBusy(true); setError('')
    try {
      const session = method === 'cashbox' ? await openCashSession(storeId, userId) : null
      const { error: payError } = await supabase.rpc('add_supplier_payment', {
        p_store_id: storeId, p_purchase_order_id: selected.id, p_amount: value, p_method: method, p_idempotency_key: requestKey.current, p_cash_session_id: session, p_reference: reference.trim() || null,
      })
      if (payError) throw payError
      setOpenId(''); setNotice('Paiement fournisseur enregistré.')
      await reload()
    } catch (cause) { setError(featureError(cause, 'Paiement impossible.')) }
    finally { setBusy(false) }
  }

  async function cancel(payment: Payment) {
    if (!window.confirm(uiText(`Annuler ce paiement de ${money(Number(payment.amount))} ?`))) return
    setBusy(true); setError('')
    const { error: cancelError } = await supabase.rpc('cancel_payment_entry', { p_store_id: storeId, p_kind: 'supplier', p_payment_id: payment.id })
    if (cancelError) setError(featureError(cancelError, 'Annulation impossible.'))
    else { setNotice('Paiement annulé.'); await reload() }
    setBusy(false)
  }

  return <section className="panel fp">
    <div className="panel-heading">
      <div className="panel-title"><Landmark size={22} /><div><h2>Dettes fournisseurs</h2><p>Ce que vous devez sur les commandes confirmées, avec les paiements déjà faits.</p></div></div>
      <div className="fp-actions"><button type="button" className="secondary-button" onClick={print} disabled={!visible.length}><Printer size={15} /> Imprimer</button>
        <button type="button" className="secondary-button" onClick={() => void reload()} disabled={loading}><RefreshCw size={15} /> Actualiser</button></div>
    </div>
    {error && <p className={missing ? 'fp-note' : 'fp-note is-bad'} role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}
    {!missing && <>
      <div className="fp-kpis">
        <div><span>Total à payer</span><strong>{money(due.reduce((sum, row) => sum + row.remaining, 0))}</strong></div>
        <div><span>Échéance dépassée</span><strong>{money(due.filter(row => row.late).reduce((sum, row) => sum + row.remaining, 0))}</strong></div>
        {bySupplier.slice(0, 3).map(([name, total]) => <div key={name}><span>{name}</span><strong>{money(total)}</strong></div>)}
      </div>
      {selected && <form className="fp-form" onSubmit={event => void pay(event)}>
        <h3>Paiement du bon {selected.order_number}</h3>
        <label className="field">Montant<input type="number" min="0.01" step="0.01" max={selected.remaining} inputMode="decimal" autoFocus value={amount} placeholder={String(selected.remaining)} onChange={event => setAmount(event.target.value)} /></label>
        <label className="field">Mode de paiement<select value={method} onChange={event => setMethod(event.target.value)}>{Object.entries(METHODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="field">Référence (facultatif)<input value={reference} maxLength={100} onChange={event => setReference(event.target.value)} /></label>
        <div className="fp-actions"><button className="primary-button" disabled={busy || !selected.remaining}>{busy ? 'Enregistrement…' : 'Enregistrer le paiement'}</button><button type="button" className="icon-button" aria-label="Fermer" onClick={() => setOpenId('')}><X size={16} /></button></div>
        {selected.paid > 0 && <div className="fp-lines" style={{ gridColumn: '1 / -1' }}>
          {data.payments.filter(payment => payment.purchase_order_id === selected.id).map(payment => <div key={payment.id}>
            <span>{new Date(payment.created_at).toLocaleDateString('fr-DZ')} · {METHODS[payment.method]}{payment.reference && <small>{payment.reference}</small>}</span>
            <span className="fp-actions"><strong>{money(Number(payment.amount))}</strong>{canCancel && <button type="button" className="icon-button" aria-label="Annuler ce paiement" disabled={busy} onClick={() => void cancel(payment)}><Trash2 size={15} /></button>}</span>
          </div>)}
        </div>}
      </form>}
      {visible.length ? <div className="table-wrap"><table>
        <thead><tr><th>Fournisseur</th><th>Bon</th><th>Échéance</th><th>Total</th><th>Payé</th><th>Reste dû</th><th>Actions</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}>
          <td><strong>{row.supplier}</strong></td>
          <td>{row.order_number}</td>
          <td>{row.due_date ? new Date(row.due_date).toLocaleDateString('fr-DZ') : '—'} {row.late && <span className="fp-tag is-bad">En retard</span>}</td>
          <td>{money(Number(row.total))}</td>
          <td>{money(row.paid)}</td>
          <td>{row.remaining > 0 ? <strong>{money(row.remaining)}</strong> : <span className="fp-tag is-ok">Payé</span>}</td>
          <td><button type="button" className="secondary-button" onClick={() => { setOpenId(row.id); setAmount(''); setReference(''); setNotice(''); setError(''); requestKey.current = crypto.randomUUID() }}><Landmark size={15} /> {row.remaining > 0 ? 'Payer' : 'Détail'}</button></td>
        </tr>)}</tbody>
      </table></div> : !loading && <div className="empty-state"><Landmark size={28} /><p>Aucune dette fournisseur.</p></div>}
      {rows.length > due.length && <button type="button" className="secondary-button" onClick={() => setShowPaid(value => !value)}>{showPaid ? 'Masquer les bons payés' : 'Voir les bons payés'}</button>}
      <p className="fp-note">Pour les commandes passées avant cette mise à jour, enregistrez les paiements déjà faits avec « Autres espèces » ou « Virement » : votre caisse du jour ne sera pas touchée.</p>
    </>}
  </section>
}
