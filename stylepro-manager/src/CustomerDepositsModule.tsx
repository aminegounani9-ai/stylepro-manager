import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Banknote, CheckCircle2, Clock3, FileText, PackageCheck, Plus, Printer, RefreshCw, Search, Wallet, X } from 'lucide-react'
import { supabase } from './lib/supabase'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'
import './customer-deposits.css'

type Customer = { id: string; full_name: string; phone: string | null }
type StockLocation = { id: string; name: string }
type Variant = { id: string; product_id: string; sku: string; size: string | null; color: string | null; sale_price: number }
type Reservation = {
  id: string
  reservation_number: number
  customer_id: string
  variant_id: string | null
  item_description: string
  quantity: number
  quantity_reserve: number
  quantity_boutique: number
  size: string | null
  color: string | null
  unit_price: number
  total_amount: number
  expected_date: string | null
  status: 'reserved' | 'ready' | 'delivered' | 'cancelled'
  notes: string | null
  created_at: string
}
type Payment = { id: string; reservation_id: string; amount: number; method: string; reference: string | null; created_at: string }
type ReservationView = Reservation & { customer_name: string; customer_phone: string; paid: number; remaining: number }
type Props = {
  storeId: string
  storeName: string
  userId: string
  currency?: string
  canAdd: boolean
  canEdit: boolean
  onCustomersChange?: (customers: Customer[]) => void
}
const money = (value: number, currency: string) => new Intl.NumberFormat('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) + ' ' + currency
const methodLabel = (method: string) => ({ cash: 'Espèces', card: 'Carte', transfer: 'Virement', other: 'Autre' } as Record<string, string>)[method] || method
const statusLabel = (status: Reservation['status']) => ({ reserved: 'Réservé', ready: 'Prêt à retirer', delivered: 'Remis au client', cancelled: 'Annulé' }[status])
const today = () => new Date().toLocaleDateString('en-CA')

export default function CustomerDepositsModule({ storeId, storeName, userId, currency = 'DZD', canAdd, canEdit, onCustomersChange }: Props) {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [reservations, setReservations] = useState<ReservationView[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [variants, setVariants] = useState<Variant[]>([])
  const [stockLocations, setStockLocations] = useState<StockLocation[]>([])
  const [sourceStock, setSourceStock] = useState({ reserve: 0, boutique: 0 })
  const [products, setProducts] = useState<Record<string, string>>({})
  const [todayDate] = useState(today)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showForm, setShowForm] = useState(false)
  const [selectedCustomer, setSelectedCustomer] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [variantId, setVariantId] = useState('')
  const [itemDescription, setItemDescription] = useState('')
  const [quantityReserve, setQuantityReserve] = useState('0')
  const [quantityBoutique, setQuantityBoutique] = useState('0')
  const [size, setSize] = useState('')
  const [color, setColor] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [advance, setAdvance] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [paymentTarget, setPaymentTarget] = useState<ReservationView | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMode, setPaymentMode] = useState('cash')
  const [paymentReference, setPaymentReference] = useState('')

  const load = useCallback(async () => {
    if (!storeId) return
    setLoading(true)
    setError('')
    try {
      const [customerResult, reservationResult, paymentResult, variantResult, productResult, locationResult] = await Promise.all([
        supabase.from('customers').select('id,full_name,phone').eq('store_id', storeId).order('full_name').limit(2000),
        supabase.from('customer_reservations').select('id,reservation_number,customer_id,variant_id,item_description,quantity,quantity_reserve,quantity_boutique,size,color,unit_price,total_amount,expected_date,status,notes,created_at').eq('store_id', storeId).order('created_at', { ascending: false }).limit(1000),
        supabase.from('customer_reservation_payments').select('id,reservation_id,amount,method,reference,created_at').eq('store_id', storeId).order('created_at', { ascending: false }).limit(5000),
        supabase.from('product_variants').select('id,product_id,sku,size,color,sale_price').eq('store_id', storeId).eq('active', true).order('sku').limit(1000),
        supabase.from('products').select('id,name').eq('store_id', storeId).eq('active', true).order('name').limit(500),
        supabase.from('stock_locations').select('id,name').eq('store_id', storeId).order('name'),
      ])
      if (customerResult.error) throw customerResult.error
      if (reservationResult.error) throw reservationResult.error
      if (paymentResult.error) throw paymentResult.error
      // Catalogue data is optional for users who only have Clients permissions.
      const customerRows = (customerResult.data || []) as Customer[]
      const reservationRows = (reservationResult.data || []) as Reservation[]
      const paymentRows = (paymentResult.data || []) as Payment[]
      const customerMap = new Map(customerRows.map(customer => [customer.id, customer]))
      const paidByReservation = new Map<string, number>()
      for (const payment of paymentRows) paidByReservation.set(payment.reservation_id, (paidByReservation.get(payment.reservation_id) || 0) + Number(payment.amount || 0))
      setCustomers(customerRows)
      onCustomersChange?.(customerRows)
      setPayments(paymentRows)
      setVariants((variantResult.data || []) as Variant[])
      if (locationResult.error) throw locationResult.error
      setStockLocations((locationResult.data || []) as StockLocation[])
      setProducts(Object.fromEntries((productResult.data || []).map(product => [String(product.id), String(product.name)])))
      setReservations(reservationRows.map(row => {
        const customer = customerMap.get(row.customer_id)
        const paid = Math.round((paidByReservation.get(row.id) || 0) * 100) / 100
        return {
          ...row,
          reservation_number: Number(row.reservation_number),
          quantity: Number(row.quantity),
          quantity_reserve: Number(row.quantity_reserve || 0),
          quantity_boutique: Number(row.quantity_boutique || 0),
          unit_price: Number(row.unit_price),
          total_amount: Number(row.total_amount),
          customer_name: customer?.full_name || 'Client introuvable',
          customer_phone: customer?.phone || '',
          paid,
          remaining: Math.max(0, Math.round((Number(row.total_amount) - paid) * 100) / 100),
        }
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de charger les bons d’arrhes.')
    } finally {
      setLoading(false)
    }
  }, [storeId, onCustomersChange])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const reserveQuantityValue = Math.max(0, Number(quantityReserve) || 0)
  const boutiqueQuantityValue = Math.max(0, Number(quantityBoutique) || 0)
  const quantityValue = reserveQuantityValue + boutiqueQuantityValue
  const priceValue = Math.max(0, Number(unitPrice) || 0)
  const totalValue = Math.round(quantityValue * priceValue * 100) / 100
  const advanceValue = Math.max(0, Number(advance) || 0)
  const remainingValue = Math.max(0, Math.round((totalValue - advanceValue) * 100) / 100)

  const filtered = useMemo(() => reservations.filter(row => {
    const term = search.trim().toLowerCase()
    const matchesSearch = !term || [String(row.reservation_number), row.customer_name, row.customer_phone, row.item_description].some(value => value.toLowerCase().includes(term))
    return matchesSearch && (statusFilter === 'all' || row.status === statusFilter)
  }), [reservations, search, statusFilter])

  const activeRows = reservations.filter(row => row.status !== 'cancelled' && row.status !== 'delivered')
  const totalAdvances = reservations.filter(row => row.status !== 'cancelled').reduce((sum, row) => sum + row.paid, 0)
  const totalDue = activeRows.reduce((sum, row) => sum + row.remaining, 0)
  const readyCount = reservations.filter(row => row.status === 'ready').length

  function resetForm() {
    setSelectedCustomer('')
    setCustomerName('')
    setCustomerPhone('')
    setVariantId('')
    setItemDescription('')
    setQuantityReserve('0')
    setQuantityBoutique('0')
    setSourceStock({ reserve: 0, boutique: 0 })
    setSize('')
    setColor('')
    setUnitPrice('')
    setAdvance('')
    setPaymentMethod('cash')
    setExpectedDate('')
    setNotes('')
  }

  async function chooseVariant(id: string) {
    setVariantId(id)
    setQuantityReserve('0')
    setQuantityBoutique('0')
    setSourceStock({ reserve: 0, boutique: 0 })
    const variant = variants.find(row => row.id === id)
    if (!variant) return
    setItemDescription(products[variant.product_id] || '')
    setSize(variant.size || '')
    setColor(variant.color || '')
    setUnitPrice(String(variant.sale_price || ''))
    const reserveLocation = stockLocations.find(location => location.name.trim().toLocaleLowerCase('fr') === 'réserve')
    const boutiqueLocation = stockLocations.find(location => location.name.trim().toLocaleLowerCase('fr') === 'boutique')
    const { data, error: movementError } = await supabase.from('stock_movements')
      .select('location_id,quantity_delta').eq('store_id', storeId).eq('variant_id', id)
    if (movementError) {
      setError('Impossible de lire le stock disponible : ' + movementError.message)
      return
    }
    const totals = (data || []).reduce((acc, movement) => {
      if (movement.location_id === reserveLocation?.id) acc.reserve += Number(movement.quantity_delta || 0)
      if (movement.location_id === boutiqueLocation?.id) acc.boutique += Number(movement.quantity_delta || 0)
      return acc
    }, { reserve: 0, boutique: 0 })
    setSourceStock({ reserve: Math.max(0, totals.reserve), boutique: Math.max(0, totals.boutique) })
  }

  async function createReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canAdd) return
    if (!customerName.trim() || customerPhone.trim().length < 5 || !itemDescription.trim() || !variantId) {
      setError('Renseignez le client et sélectionnez un article du catalogue.')
      return
    }
    if (!Number.isSafeInteger(reserveQuantityValue) || !Number.isSafeInteger(boutiqueQuantityValue) || quantityValue < 1 || reserveQuantityValue > sourceStock.reserve || boutiqueQuantityValue > sourceStock.boutique || priceValue <= 0 || totalValue <= 0) {
      setError('Vérifiez les quantités : elles doivent être entières et ne pas dépasser le stock disponible dans chaque source.')
      return
    }
    if (advanceValue <= 0 || advanceValue > totalValue) {
      setError('L’avance doit être positive et ne peut pas dépasser le montant total.')
      return
    }
    setSaving(true)
    setError('')
    setMessage('')
    try {
      let cashSessionId: string | null = null
      if (paymentMethod === 'cash') {
        const { data: cashSession, error: cashSessionError } = await supabase.from('cash_register_sessions')
          .select('id').eq('store_id', storeId).eq('cashier_id', userId).eq('status', 'open').maybeSingle()
        if (cashSessionError) throw cashSessionError
        if (!cashSession) throw new Error('Ouvrez votre caisse dans Ventes / Caisse avant d’enregistrer une avance en espèces.')
        cashSessionId = cashSession.id
      }
      const { data, error: rpcError } = await supabase.rpc('create_customer_reservation_from_stock', {
        p_store_id: storeId,
        p_customer_name: customerName.trim(),
        p_customer_phone: customerPhone.trim(),
        p_item_description: itemDescription.trim(),
        p_quantity: quantityValue,
        p_quantity_reserve: reserveQuantityValue,
        p_quantity_boutique: boutiqueQuantityValue,
        p_unit_price: priceValue,
        p_total_amount: totalValue,
        p_advance_amount: advanceValue,
        p_payment_method: paymentMethod,
        p_variant_id: variantId || null,
        p_size: size.trim() || null,
        p_color: color.trim() || null,
        p_expected_date: expectedDate || null,
        p_notes: notes.trim() || null,
        p_cash_session_id: cashSessionId,
      })
      if (rpcError) throw rpcError
      const row = Array.isArray(data) ? data[0] : data
      if (!row?.reservation_id || row?.reservation_number == null) throw new Error('Le bon d’arrhes n’a pas été créé correctement.')
      setMessage('Bon d’arrhes #' + row.reservation_number + ' créé avec succès. Le client est enregistré dans le fichier Clients.')
      setShowForm(false)
      resetForm()
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Échec de création du bon d’arrhes.')
    } finally {
      setSaving(false)
    }
  }

  async function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!paymentTarget) return
    const amount = Number(paymentAmount)
    if (!Number.isFinite(amount) || amount <= 0 || amount > paymentTarget.remaining) {
      setError('Le règlement doit être positif et inférieur ou égal au solde restant.')
      return
    }
    setSaving(true)
    setError('')
    setMessage('')
    try {
      let cashSessionId: string | null = null
      if (paymentMode === 'cash') {
        const { data: cashSession, error: cashSessionError } = await supabase.from('cash_register_sessions')
          .select('id').eq('store_id', storeId).eq('cashier_id', userId).eq('status', 'open').maybeSingle()
        if (cashSessionError) throw cashSessionError
        if (!cashSession) throw new Error('Ouvrez votre caisse dans Ventes / Caisse avant d’enregistrer un règlement en espèces.')
        cashSessionId = cashSession.id
      }
      const { error: rpcError } = await supabase.rpc('add_customer_reservation_payment', {
        p_store_id: storeId,
        p_reservation_id: paymentTarget.id,
        p_amount: amount,
        p_method: paymentMode,
        p_reference: paymentReference.trim() || null,
        p_cash_session_id: cashSessionId,
      })
      if (rpcError) throw rpcError
      setPaymentTarget(null)
      setPaymentAmount('')
      setPaymentReference('')
      setMessage('Règlement enregistré. Le solde du bon a été actualisé.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’enregistrer le règlement.')
    } finally {
      setSaving(false)
    }
  }

  async function changeStatus(row: ReservationView, status: Reservation['status']) {
    if (!canEdit) return
    if (status === 'delivered' && row.remaining > 0) {
      setError('Impossible de clôturer ce bon : le solde reste à payer.')
      return
    }
    if (status === 'cancelled' && row.paid > 0) {
      setError('Ce bon comporte déjà un acompte. Enregistrez d’abord le remboursement ou traitez-le avec le responsable.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { error: updateError } = await supabase.from('customer_reservations')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('store_id', storeId).eq('id', row.id)
      if (updateError) throw updateError
      setMessage('Statut du bon #' + row.reservation_number + ' mis à jour.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de modifier le statut.')
    } finally {
      setSaving(false)
    }
  }

  function printBon(row: ReservationView) {
    const rowPayments = payments.filter(payment => payment.reservation_id === row.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
    const paymentRows = rowPayments.map(payment => '<tr><td>' + escapePrintHtml(new Date(payment.created_at).toLocaleString('fr-DZ')) + '</td><td>' + escapePrintHtml(methodLabel(payment.method)) + '</td><td style="text-align:right">' + escapePrintHtml(money(Number(payment.amount), currency)) + '</td></tr>').join('')
    const content = `
      <div class="deposit-receipt">
        <div class="deposit-receipt-banner"><span>BON D’ARRHES</span><strong>N° ${escapePrintHtml(String(row.reservation_number))}</strong></div>
        <div class="deposit-receipt-meta"><span>Date : ${escapePrintHtml(new Date(row.created_at).toLocaleString('fr-DZ'))}</span><span>Statut : ${escapePrintHtml(statusLabel(row.status))}</span></div>
        <h3>Informations du client</h3>
        <p><strong>Nom :</strong> ${escapePrintHtml(row.customer_name)} &nbsp; <strong>Téléphone :</strong> ${escapePrintHtml(row.customer_phone || '—')}</p>
        <h3>Article réservé</h3>
        <table><thead><tr><th>Désignation</th><th>Qté</th><th>Réserve</th><th>Boutique</th><th>Taille</th><th>Couleur</th><th>Prix unitaire</th><th>Total</th></tr></thead><tbody><tr><td>${escapePrintHtml(row.item_description)}</td><td>${row.quantity}</td><td>${row.quantity_reserve}</td><td>${row.quantity_boutique}</td><td>${escapePrintHtml(row.size || '—')}</td><td>${escapePrintHtml(row.color || '—')}</td><td>${escapePrintHtml(money(row.unit_price, currency))}</td><td>${escapePrintHtml(money(row.total_amount, currency))}</td></tr></tbody></table>
        <div class="summary-grid"><div class="summary-card"><span>Montant total</span><strong>${escapePrintHtml(money(row.total_amount, currency))}</strong></div><div class="summary-card"><span>Avance reçue</span><strong>${escapePrintHtml(money(row.paid, currency))}</strong></div><div class="summary-card"><span>Reste à payer</span><strong>${escapePrintHtml(money(row.remaining, currency))}</strong></div></div>
        ${row.expected_date ? '<p><strong>Date prévue de retrait :</strong> ' + escapePrintHtml(new Date(row.expected_date + 'T00:00:00').toLocaleDateString('fr-DZ')) + '</p>' : ''}
        ${row.notes ? '<p><strong>Remarque :</strong> ' + escapePrintHtml(row.notes) + '</p>' : ''}
        <h3>Historique des règlements</h3><table><thead><tr><th>Date</th><th>Mode</th><th>Montant</th></tr></thead><tbody>${paymentRows || '<tr><td colspan="3">Aucun règlement enregistré.</td></tr>'}</tbody></table>
        <div class="deposit-signatures"><span>Signature du client</span><span>Signature / cachet boutique</span></div>
        <p class="deposit-receipt-note">Ce document confirme la réservation et les avances reçues. Il ne constitue pas une facture de vente. La sortie du stock et la vente seront enregistrées lors de la remise effective de l’article.</p>
      </div>`
    if (!openPrintPreview({ title: 'Bon d’arrhes #' + row.reservation_number, storeName, subtitle: row.customer_name + ' · ' + row.customer_phone, content, format: 'a4' })) {
      setError('Autorisez les fenêtres pop-up pour imprimer le bon.')
    }
  }

  return <section className="panel customer-deposits-panel">
    <header className="customer-deposits-hero">
      <div className="customer-deposits-heading">
        <div className="customer-deposits-icon"><Wallet size={22}/></div>
        <div><span className="customer-deposits-eyebrow">GESTION CLIENTÈLE</span><h2>Bons d’arrhes & réservations</h2><p>Enregistrez les articles réservés, les avances reçues et le solde à régler.</p></div>
      </div>
      <div className="customer-deposits-actions">
        <button type="button" className="secondary-button" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/> Actualiser</button>
        {canAdd && <button type="button" className="primary-button" onClick={() => { setError(''); setMessage(''); setShowForm(value => !value) }}><Plus size={16}/> Nouveau bon d’arrhes</button>}
      </div>
    </header>
    {error && <div className="alert error">{error}</div>}
    {message && <div className="customer-deposits-message"><CheckCircle2 size={16}/>{message}</div>}
    <div className="customer-deposits-kpis">
      <article><span><FileText size={16}/> Bons actifs</span><strong>{activeRows.length}</strong><small>Réservés ou prêts à retirer</small></article>
      <article><span><Banknote size={16}/> Avances encaissées</span><strong>{money(totalAdvances, currency)}</strong><small>Hors bons annulés</small></article>
      <article><span><Wallet size={16}/> Solde restant</span><strong>{money(totalDue, currency)}</strong><small>À percevoir sur les bons actifs</small></article>
      <article><span><PackageCheck size={16}/> Prêts à retirer</span><strong>{readyCount}</strong><small>En attente de remise au client</small></article>
    </div>

    {showForm && <form className="customer-deposit-form" onSubmit={createReservation}>
      <div className="customer-deposit-form-title"><div><h3><Plus size={18}/> Nouveau bon d’arrhes</h3><p>Les coordonnées sont enregistrées dans le module Clients et réutilisables dans la caisse et les livraisons.</p></div><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Fermer"><X size={18}/></button></div>
      <div className="customer-deposit-form-grid">
        <label className="customer-deposit-field customer-deposit-full"><span>Client existant (facultatif)</span><select value={selectedCustomer} onChange={event => { const id = event.target.value; setSelectedCustomer(id); const customer = customers.find(row => row.id === id); if (customer) { setCustomerName(customer.full_name); setCustomerPhone(customer.phone || '') } }}><option value="">Nouveau client / saisir manuellement</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.full_name}{customer.phone ? ' — ' + customer.phone : ''}</option>)}</select></label>
        <label className="customer-deposit-field"><span>Nom du client *</span><input required minLength={2} maxLength={150} value={customerName} onChange={event => { setCustomerName(event.target.value); setSelectedCustomer('') }} placeholder="Nom et prénom"/></label>
        <label className="customer-deposit-field"><span>Numéro de téléphone *</span><input required minLength={5} maxLength={30} type="tel" value={customerPhone} onChange={event => { setCustomerPhone(event.target.value); setSelectedCustomer('') }} placeholder="05 / 06 / 07…"/></label>
        <label className="customer-deposit-field customer-deposit-full"><span>Article du catalogue (facultatif)</span><select value={variantId} onChange={event => chooseVariant(event.target.value)}><option value="">Article personnalisé / non catalogué</option>{variants.map(variant => <option key={variant.id} value={variant.id}>{products[variant.product_id] || 'Article'} · {variant.sku}{variant.size ? ' · ' + variant.size : ''}{variant.color ? ' · ' + variant.color : ''}</option>)}</select></label>
        <label className="customer-deposit-field customer-deposit-full"><span>Désignation de l’article réservé *</span><input required maxLength={300} value={itemDescription} onChange={event => { setItemDescription(event.target.value); setVariantId('') }} placeholder="Ex. Veste noire / robe sur commande…"/></label>
        <label className="customer-deposit-field"><span>Quantité depuis Réserve *</span><input required type="number" min="0" max={sourceStock.reserve} step="1" value={quantityReserve} onChange={event => setQuantityReserve(event.target.value)}/><small>Disponible : {sourceStock.reserve}</small></label>
        <label className="customer-deposit-field"><span>Quantité depuis Boutique *</span><input required type="number" min="0" max={sourceStock.boutique} step="1" value={quantityBoutique} onChange={event => setQuantityBoutique(event.target.value)}/><small>Disponible : {sourceStock.boutique}</small></label>
        <div className="customer-deposit-total-box"><span>Quantité totale réservée</span><strong>{quantityValue}</strong><small>Réserve {reserveQuantityValue} + Boutique {boutiqueQuantityValue}</small></div>
        <label className="customer-deposit-field"><span>Taille</span><input maxLength={40} value={size} onChange={event => setSize(event.target.value)} placeholder="S, M, 42…"/></label>
        <label className="customer-deposit-field"><span>Couleur</span><input maxLength={60} value={color} onChange={event => setColor(event.target.value)} placeholder="Noir, bleu…"/></label>
        <label className="customer-deposit-field"><span>Prix unitaire ({currency}) *</span><input required type="number" min="0.01" step="0.01" value={unitPrice} onChange={event => setUnitPrice(event.target.value)} placeholder="0,00"/></label>
        <label className="customer-deposit-field"><span>Date prévue de retrait</span><input type="date" min={todayDate} value={expectedDate} onChange={event => setExpectedDate(event.target.value)}/></label>
        <div className="customer-deposit-total-box"><span>Montant total calculé</span><strong>{money(totalValue, currency)}</strong><small>{quantityValue || 0} × {money(priceValue, currency)}</small></div>
        <label className="customer-deposit-field"><span>Avance reçue *</span><input required type="number" min="0.01" max={totalValue || undefined} step="0.01" value={advance} onChange={event => setAdvance(event.target.value)} placeholder="Montant de l’arrhes"/></label>
        <label className="customer-deposit-field"><span>Mode de paiement *</span><select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option value="cash">Espèces</option><option value="card">Carte</option><option value="transfer">Virement</option><option value="other">Autre</option></select></label>
        <div className="customer-deposit-balance"><span>Reste à payer</span><strong>{money(remainingValue, currency)}</strong></div>
        <label className="customer-deposit-field customer-deposit-full"><span>Remarque / détails complémentaires</span><textarea rows={2} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Détails de la commande, délai, consignes…"/></label>
      </div>
      <div className="customer-deposit-form-footer"><span><CheckCircle2 size={15}/> Le stock est immédiatement déduit de Réserve / Boutique et l’avance est historisée.</span><button type="submit" className="primary-button" disabled={saving || !customerName.trim() || !customerPhone.trim() || !itemDescription.trim() || !variantId || quantityValue < 1}>{saving ? 'Enregistrement…' : 'Créer le bon et enregistrer l’avance'}</button></div>
    </form>}

    {paymentTarget && <form className="customer-deposit-payment-form" onSubmit={addPayment}>
      <div><h3>Ajouter un règlement · Bon #{paymentTarget.reservation_number}</h3><p>Solde actuel : <strong>{money(paymentTarget.remaining, currency)}</strong></p></div>
      <label>Montant<input autoFocus required type="number" min="0.01" max={paymentTarget.remaining} step="0.01" value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)}/></label>
      <label>Mode<select value={paymentMode} onChange={event => setPaymentMode(event.target.value)}><option value="cash">Espèces</option><option value="card">Carte</option><option value="transfer">Virement</option><option value="other">Autre</option></select></label>
      <label>Référence (facultatif)<input value={paymentReference} onChange={event => setPaymentReference(event.target.value)} placeholder="Référence du paiement"/></label>
      <div className="customer-deposit-payment-actions"><button type="button" className="secondary-button" onClick={() => setPaymentTarget(null)}>Annuler</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer le règlement'}</button></div>
    </form>}

    <div className="customer-deposits-toolbar">
      <div className="customer-deposits-search"><Search size={17}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher par N° bon, client, téléphone ou article…"/></div>
      <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filtrer par statut"><option value="all">Tous les statuts</option><option value="reserved">Réservés</option><option value="ready">Prêts à retirer</option><option value="delivered">Remis</option><option value="cancelled">Annulés</option></select>
      <span>{filtered.length} bon(s)</span>
    </div>
    <div className="customer-deposits-table-wrap">
      <table className="customer-deposits-table">
        <thead><tr><th>Bon</th><th>Client</th><th>Article</th><th>Total</th><th>Avance</th><th>Reste</th><th>Retrait prévu</th><th>Statut</th><th>Actions</th></tr></thead>
        <tbody>
          {filtered.map(row => <tr key={row.id}>
            <td><strong>#{row.reservation_number}</strong><small>{new Date(row.created_at).toLocaleDateString('fr-DZ')}</small></td>
            <td><strong>{row.customer_name}</strong><small>{row.customer_phone || '—'}</small></td>
            <td><strong>{row.item_description}</strong><small>{row.quantity} × {row.size || 'Taille —'} · {row.color || 'Couleur —'}</small></td>
            <td>{money(row.total_amount, currency)}</td><td className="deposit-paid">{money(row.paid, currency)}</td><td className={row.remaining > 0 ? 'deposit-due' : 'deposit-paid'}>{money(row.remaining, currency)}</td>
            <td>{row.expected_date ? new Date(row.expected_date + 'T00:00:00').toLocaleDateString('fr-DZ') : '—'}</td>
            <td><span className={'customer-deposit-status status-' + row.status}>{statusLabel(row.status)}</span></td>
            <td><div className="customer-deposit-row-actions"><button type="button" title="Imprimer le bon" onClick={() => printBon(row)}><Printer size={15}/></button>{canEdit && row.remaining > 0 && !['cancelled','delivered'].includes(row.status) && <button type="button" title="Ajouter un règlement" onClick={() => { setPaymentTarget(row); setPaymentAmount(String(row.remaining)); setError('') }}><Plus size={15}/></button>}{canEdit && !['delivered','cancelled'].includes(row.status) && <select aria-label="Modifier le statut" value={row.status} disabled={saving} onChange={event => void changeStatus(row, event.target.value as Reservation['status'])}><option value="reserved">Réservé</option><option value="ready">Prêt à retirer</option>{row.remaining === 0 && <option value="delivered">Remis au client</option>}<option value="cancelled">Annulé</option></select>}</div></td>
          </tr>)}
          {!filtered.length && <tr><td colSpan={9} className="customer-deposits-empty">{loading ? 'Chargement des bons…' : reservations.length ? 'Aucun bon ne correspond à votre recherche.' : 'Aucun bon d’arrhes enregistré pour cette boutique.'}</td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="customer-deposits-footnote"><Clock3 size={15}/><span>La quantité réservée est immédiatement retirée du stock disponible de sa source. En cas d’annulation autorisée, les quantités sont automatiquement réintégrées. La réservation et ses avances restent distinctes du chiffre d’affaires des ventes.</span></footer>
  </section>
}
