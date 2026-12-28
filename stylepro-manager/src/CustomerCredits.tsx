import { useCallback, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { HandCoins, MessageCircle, Printer, RefreshCw, Trash2, X } from 'lucide-react'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import { printTable } from './lib/printPreview'
import { featureError } from './lib/featureErrors'
import { openCashSession } from './lib/cashSession'
import { whatsappLink } from './lib/phone'
import { uiText } from './i18n/translate'
import { useFeatureData } from './useFeatureData'
import './feature-panels.css'

type Payment = { id: string; credit_id: string; amount: number; method: string; created_at: string }
type Credit = {
  id: string; sale_id: string; customer_id: string; amount: number; due_date: string | null; created_at: string
  sale: { sale_number: number } | null; customer: { full_name: string; phone: string | null } | null
}
type Props = { storeId: string; userId: string; storeName: string; currency: string; canEdit: boolean; canCancel: boolean }

const METHODS: Record<string, string> = { cash: 'Espèces', card: 'Carte', transfer: 'Virement', other: 'Autre', return: 'Retour d’article' }
const today = () => new Date().toISOString().slice(0, 10)

export default function CustomerCredits({ storeId, userId, storeName, currency, canEdit, canCancel }: Props) {
  const load = useCallback(async () => {
    const [credits, payments] = await Promise.all([
      fetchAll<Credit>((from, to) => supabase.from('customer_credits')
        .select('id,sale_id,customer_id,amount,due_date,created_at,sale:sales(sale_number),customer:customers(full_name,phone)')
        .eq('store_id', storeId).order('id').range(from, to)),
      fetchAll<Payment>((from, to) => supabase.from('customer_credit_payments').select('id,credit_id,amount,method,created_at').eq('store_id', storeId).order('id').range(from, to)),
    ])
    return { credits, payments }
  }, [storeId])
  const { data, loading, missing, error, setError, reload } = useFeatureData(load, { credits: [] as Credit[], payments: [] as Payment[] })
  const [openId, setOpenId] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [showPaid, setShowPaid] = useState(false)
  // The same key is kept while a payment is retried, so a lost answer never records it twice.
  const requestKey = useRef('')
  const money = (value: number) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`

  const rows = useMemo(() => {
    const paid = new Map<string, number>()
    for (const payment of data.payments) paid.set(payment.credit_id, (paid.get(payment.credit_id) ?? 0) + Number(payment.amount))
    return data.credits.map(credit => {
      const remaining = Math.max(0, Math.round((Number(credit.amount) - (paid.get(credit.id) ?? 0)) * 100) / 100)
      return { ...credit, remaining, late: remaining > 0 && Boolean(credit.due_date) && credit.due_date! < today() }
    }).sort((a, b) => Number(b.late) - Number(a.late) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || b.created_at.localeCompare(a.created_at))
  }, [data])
  const due = rows.filter(row => row.remaining > 0)
  const visible = showPaid ? rows : due
  const selected = rows.find(row => row.id === openId)

  function open(id: string) {
    setOpenId(id); setAmount(''); setMethod('cash'); setNotice(''); setError('')
    requestKey.current = crypto.randomUUID()
  }

  async function pay(event: FormEvent) {
    event.preventDefault()
    if (!selected || busy) return
    const value = amount.trim() ? Number(amount) : selected.remaining
    if (!Number.isFinite(value) || value <= 0 || value > selected.remaining) { setError('Le règlement doit être positif et inférieur ou égal au solde restant.'); return }
    setBusy(true); setError('')
    try {
      const session = method === 'cash' ? await openCashSession(storeId, userId) : null
      const { error: payError } = await supabase.rpc('add_customer_credit_payment', {
        p_store_id: storeId, p_credit_id: selected.id, p_amount: value, p_method: method, p_idempotency_key: requestKey.current, p_cash_session_id: session,
      })
      if (payError) throw payError
      setOpenId(''); setNotice('Règlement enregistré.')
      await reload()
    } catch (cause) { setError(featureError(cause, 'Règlement impossible.')) }
    finally { setBusy(false) }
  }

  async function cancel(payment: Payment) {
    if (!window.confirm(uiText(`Annuler ce règlement de ${money(Number(payment.amount))} ?`))) return
    setBusy(true); setError('')
    const { error: cancelError } = await supabase.rpc('cancel_payment_entry', { p_store_id: storeId, p_kind: 'credit', p_payment_id: payment.id })
    if (cancelError) setError(featureError(cancelError, 'Annulation impossible.'))
    else { setNotice('Règlement annulé.'); await reload() }
    setBusy(false)
  }

  function print() {
    const opened = printTable({
      title: 'Ventes à crédit', storeName, format: 'a4',
      summary: [['Total à recevoir', money(due.reduce((sum, row) => sum + row.remaining, 0))], ['En retard', money(due.filter(row => row.late).reduce((sum, row) => sum + row.remaining, 0))]],
      columns: ['Client', 'Téléphone', 'Facture', 'Échéance', `Montant (${currency})`, `Reste à payer (${currency})`, 'Statut'],
      rows: visible.map(row => [row.customer?.full_name, row.customer?.phone, `#${row.sale?.sale_number ?? '—'}`, row.due_date && new Date(row.due_date).toLocaleDateString('fr-DZ'), Number(row.amount).toLocaleString('fr-DZ'), row.remaining.toLocaleString('fr-DZ'), row.late ? 'En retard' : row.remaining > 0 ? 'En cours' : 'Payé']),
    })
    if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.')
  }
  const reminder = (row: typeof rows[number]) => whatsappLink(row.customer?.phone,
    `Bonjour ${row.customer?.full_name ?? ''}, il reste ${money(row.remaining)} à régler sur votre achat n° ${row.sale?.sale_number ?? ''} chez ${storeName}. Merci !\n\nمرحبا، بقي مبلغ ${money(row.remaining)} من مشترياتكم رقم ${row.sale?.sale_number ?? ''} لدى ${storeName}. شكرا لكم!`)

  return <section className="panel fp">
    <div className="panel-heading">
      <div className="panel-title"><HandCoins size={22} /><div><h2>Ventes à crédit</h2><p>Ce que vos clients vous doivent. Une vente à crédit se fait depuis la caisse, avec le bouton « Crédit ».</p></div></div>
      <div className="fp-actions"><button type="button" className="secondary-button" onClick={print} disabled={!visible.length}><Printer size={15} /> Imprimer</button>
        <button type="button" className="secondary-button" onClick={() => void reload()} disabled={loading}><RefreshCw size={15} /> Actualiser</button></div>
    </div>
    {error && <p className={missing ? 'fp-note' : 'fp-note is-bad'} role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}
    {!missing && <>
      <div className="fp-kpis">
        <div><span>Total à recevoir</span><strong>{money(due.reduce((sum, row) => sum + row.remaining, 0))}</strong></div>
        <div><span>Clients qui doivent</span><strong>{new Set(due.map(row => row.customer_id)).size}</strong></div>
        <div><span>En retard</span><strong>{money(due.filter(row => row.late).reduce((sum, row) => sum + row.remaining, 0))}</strong></div>
      </div>
      {selected && <form className="fp-form" onSubmit={event => void pay(event)}>
        <h3>Règlement de {selected.customer?.full_name}</h3>
        <label className="field">Montant<input type="number" min="0.01" step="0.01" max={selected.remaining} inputMode="decimal" autoFocus value={amount} placeholder={String(selected.remaining)} onChange={event => setAmount(event.target.value)} /></label>
        <label className="field">Mode de paiement<select value={method} onChange={event => setMethod(event.target.value)}>{['cash', 'card', 'transfer', 'other'].map(key => <option key={key} value={key}>{METHODS[key]}</option>)}</select></label>
        <div className="fp-actions"><button className="primary-button" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer le règlement'}</button><button type="button" className="icon-button" aria-label="Fermer" onClick={() => setOpenId('')}><X size={16} /></button></div>
        {data.payments.some(payment => payment.credit_id === selected.id) && <div className="fp-lines" style={{ gridColumn: '1 / -1' }}>
          {data.payments.filter(payment => payment.credit_id === selected.id).map(payment => <div key={payment.id}>
            <span>{new Date(payment.created_at).toLocaleDateString('fr-DZ')} · {METHODS[payment.method]}</span>
            <span className="fp-actions"><strong>{money(Number(payment.amount))}</strong>{canCancel && payment.method !== 'return' && Number(payment.amount) > 0 && <button type="button" className="icon-button" aria-label="Annuler ce règlement" disabled={busy} onClick={() => void cancel(payment)}><Trash2 size={15} /></button>}</span>
          </div>)}
        </div>}
      </form>}
      {visible.length ? <div className="table-wrap"><table>
        <thead><tr><th>Client</th><th>Facture</th><th>Échéance</th><th>Montant à crédit</th><th>Reste à payer</th><th>Actions</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}>
          <td><strong>{row.customer?.full_name ?? '—'}</strong><small dir="ltr">{row.customer?.phone}</small></td>
          <td>#{row.sale?.sale_number ?? '—'}</td>
          <td>{row.due_date ? new Date(row.due_date).toLocaleDateString('fr-DZ') : '—'} {row.late && <span className="fp-tag is-bad">En retard</span>}</td>
          <td>{money(Number(row.amount))}</td>
          <td>{row.remaining > 0 ? <strong>{money(row.remaining)}</strong> : <span className="fp-tag is-ok">Payé</span>}</td>
          <td><div className="fp-actions">
            {canEdit && <button type="button" className="secondary-button" onClick={() => open(row.id)}><HandCoins size={15} /> {row.remaining > 0 ? 'Régler' : 'Détail'}</button>}
            {row.remaining > 0 && reminder(row) && <a className="secondary-button" href={reminder(row)} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Rappeler</a>}
          </div></td>
        </tr>)}</tbody>
      </table></div> : !loading && <div className="empty-state"><HandCoins size={28} /><p>Aucune dette en cours.</p></div>}
      {rows.length > due.length && <button type="button" className="secondary-button" onClick={() => setShowPaid(value => !value)}>{showPaid ? 'Masquer les crédits payés' : 'Voir les crédits payés'}</button>}
    </>}
  </section>
}
