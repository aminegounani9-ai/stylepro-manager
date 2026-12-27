import { uiText } from './i18n/translate'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ReactNode } from 'react'
import { Truck, Plus, RefreshCw, Search, Package, ClipboardList, MapPin, Phone, User, Eye, RotateCcw, Printer, CheckCircle2, Clock3, AlertCircle, X, Trash2, Filter } from 'lucide-react'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import ShipmentsPanel from './ShipmentsPanel'
import { getLocalRecords, cacheServerRecord, enqueueSyncOperation, type EntityTable } from './lib/offlineDb'
import './livraison.css'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'

type Delivery = { id: string; delivery_number: number | string; status: string; customer_id: string | null; recipient_name: string | null; recipient_phone: string | null; delivery_address: string | null; notes: string | null; created_at: string }
type Product = { id: string; name: string }
type Variant = { id: string; product_id: string; sku: string; size: string | null; color: string | null; sale_price: number; purchase_cost: number; active: boolean }
type Customer = { id: string; full_name: string; phone: string | null }
type Allocation = { id: string; delivery_item_id: string; location_id: string; storage_position_id: string | null; quantity_dispatched: number; quantity_returned: number }
type Item = { id: string; delivery_id: string; variant_id: string; quantity: number; unit_price: number; variant: Variant | null; product: Product | null; allocations: Allocation[] }
type Position = { id: string; location_id: string; zone_code: string | null; aisle_code: string | null; shelf_code: string | null; level_code: string | null; position_label: string | null }
type ReturnRecord = { id: string; return_number: number | string; delivery_id: string; reason: string | null; notes: string | null; created_at: string }
type DraftLine = { key: string; variant_id: string; quantity: string; unit_price: string; location_id: string }
type ReturnLine = { delivery_item_id: string; quantity: string; condition: 'new' | 'damaged' | 'defective'; location_id: string; storage_position_id: string }
type Props = { storeId: string; userId: string; storeName?: string; currency?: string; canEditShipments?: boolean }
type ShippingRate = { wilaya_code: string; wilaya_name: string; delivery_price: number }
type DeliveryItemSummary = { delivery_id: string; variant_id: string; quantity: number; unit_price: number }

const BOUTIQUE = '5f2ccda1-58c1-4282-997b-309698834ad7'
const RESERVE = 'd67f391c-a873-4b56-a8db-0e709117eae6'
const money = (n: number) => new Intl.NumberFormat('fr-DZ', { style: 'currency', currency: 'DZD', maximumFractionDigits: 0 }).format(Number(n || 0))
const dateLabel = (s: string) => new Date(s).toLocaleDateString('fr-DZ')
const getErrorMessage = (error: unknown, fallback: string) => {
  if (error && typeof error === 'object') {
    const value = error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown }
    const message = typeof value.message === 'string' ? value.message : ''
    const details = typeof value.details === 'string' ? value.details : ''
    const hint = typeof value.hint === 'string' ? value.hint : ''
    const code = typeof value.code === 'string' ? value.code : ''
    const combined = [message, details, hint, code ? 'Code ' + code : ''].filter(Boolean).join(' · ')
    if (combined) return combined
  }
  return error instanceof Error ? error.message : fallback
}
const statusLabel = (s: string) => ({ draft: 'Brouillon', confirmed: 'Sortie confirmée', dispatched: 'Expédiée', partially_returned: 'Retour partiel', returned: 'Retournée', failed: 'Échec' }[s] || s)
const statusClass = (s: string) => ({ draft: 'draft', confirmed: 'confirmed', dispatched: 'confirmed', partially_returned: 'partial', returned: 'returned', failed: 'failed' }[s] || 'draft')
const deliveryTariff = (notes: string | null) => { const match = notes?.match(/Livraison:\s*(\d{2})\s*-\s*([^|]+)\|\s*Tarif:\s*([0-9.]+)\s*(.*)/i); return match ? { code: match[1], wilaya: match[2].trim(), price: Number(match[3]), currency: match[4].trim() || 'DZD' } : null }

export default function LivraisonModule({ storeId, userId, storeName = 'StylePro Manager', currency = 'DZD', canEditShipments = false }: Props) {
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [deliveryItems, setDeliveryItems] = useState<DeliveryItemSummary[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [variants, setVariants] = useState<Variant[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [returns, setReturns] = useState<ReturnRecord[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [recipientName, setRecipientName] = useState('')
  const [recipientPhone, setRecipientPhone] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [address, setAddress] = useState('')
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([])
  const [selectedWilaya, setSelectedWilaya] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([{ key: 'line-1', variant_id: '', quantity: '1', unit_price: '', location_id: BOUTIQUE }])
  const [selected, setSelected] = useState<Delivery | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [deliveryPrintFormat, setDeliveryPrintFormat] = useState<'system' | 'thermal'>('system')
  const [showReturn, setShowReturn] = useState(false)
  const [showDispatchConfirm, setShowDispatchConfirm] = useState(false)
  const [dispatchSources, setDispatchSources] = useState<Record<string, string>>({})
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([])
  const [returnReason, setReturnReason] = useState('')
  const [returnNotes, setReturnNotes] = useState('')
  const [returnSaving, setReturnSaving] = useState(false)

  const loadData = useCallback(async () => {
    if (!storeId) return
    setLoading(true); setError('')
    const tables: EntityTable[] = ['deliveries','products','product_variants','customers','stock_movements','stock_storage_positions','delivery_returns']
    const cache = async (table: EntityTable, rows: Array<Record<string, unknown>>) => {
      await Promise.all(rows.map(row => cacheServerRecord(table, storeId, row)))
    }
    const cached = async <T,>(table: EntityTable): Promise<T[]> =>
      (await getLocalRecords<T>(storeId, table)).map(row => row.data)
    try {
      const rows: unknown[][] = await Promise.all([
        fetchAll((from, to) => supabase.from('deliveries').select('id,delivery_number,status,customer_id,recipient_name,recipient_phone,delivery_address,notes,created_at').eq('store_id', storeId).order('created_at', { ascending: false }).order('id').range(from, to)),
        fetchAll((from, to) => supabase.from('products').select('id,name').eq('store_id', storeId).eq('active', true).order('id').range(from, to)),
        fetchAll((from, to) => supabase.from('product_variants').select('id,product_id,sku,size,color,sale_price,purchase_cost,active').eq('store_id', storeId).eq('active', true).order('id').range(from, to)),
        fetchAll((from, to) => supabase.from('customers').select('id,full_name,phone').eq('store_id', storeId).order('full_name').order('id').range(from, to)),
        fetchAll((from, to) => supabase.from('stock_movements').select('id,variant_id,location_id,quantity_delta').eq('store_id', storeId).order('id').range(from, to)),
        fetchAll((from, to) => supabase.from('stock_storage_positions').select('id,location_id,zone_code,aisle_code,shelf_code,level_code,position_label').eq('store_id', storeId).order('id').range(from, to)),
        fetchAll((from, to) => supabase.from('delivery_returns').select('id,return_number,delivery_id,reason,notes,created_at').eq('store_id', storeId).order('created_at', { ascending: false }).order('id').range(from, to)),
      ])
      await Promise.all(tables.map((table, index) => cache(table, rows[index] as Array<Record<string, unknown>>)))
      setDeliveries(rows[0] as Delivery[])
      setDeliveryItems(await fetchAll<DeliveryItemSummary>((from, to) => supabase.from('delivery_items').select('id,delivery_id,variant_id,quantity,unit_price').eq('store_id', storeId).order('id').range(from, to)))
      setProducts(rows[1] as Product[])
      setVariants(rows[2] as Variant[])
      setCustomers(rows[3] as Customer[])
      setPositions(rows[5] as Position[])
      setReturns(rows[6] as ReturnRecord[])
      const totals: Record<string, number> = {}
      for (const m of rows[4] as Array<{variant_id:string;location_id:string;quantity_delta:number}>) {
        const key = String(m.variant_id) + ':' + String(m.location_id)
        totals[key] = (totals[key] || 0) + Number(m.quantity_delta || 0)
      }
      setStock(totals)
    } catch (e) {
      try {
        const [deliveries, products, variants, customers, movements, positions, returns] = await Promise.all([
          cached<Delivery>('deliveries'), cached<Product>('products'), cached<Variant>('product_variants'),
          cached<Customer>('customers'), cached<{variant_id:string;location_id:string;quantity_delta:number}>('stock_movements'),
          cached<Position>('stock_storage_positions'), cached<ReturnRecord>('delivery_returns')
        ])
        if (!deliveries.length && !products.length && !variants.length) throw e
        setDeliveries(deliveries); setProducts(products); setVariants(variants); setCustomers(customers)
        const cachedItems = await cached<DeliveryItemSummary>('delivery_items').catch(() => [])
        setDeliveryItems(cachedItems)
        setPositions(positions); setReturns(returns)
        const totals: Record<string, number> = {}
        for (const m of movements) {
          const key = String(m.variant_id) + ':' + String(m.location_id)
          totals[key] = (totals[key] || 0) + Number(m.quantity_delta || 0)
        }
        setStock(totals)
        setError('Mode hors ligne : données affichées depuis le cache local. Les modifications nécessitent une connexion.')
      } catch {
        setError(e instanceof Error ? e.message : 'Chargement impossible.')
      }
    } finally { setLoading(false) }
  }, [storeId])

  useEffect(() => {
    let active = true
    const loadShippingRates = async () => {
      const { data, error: ratesError } = await supabase.from('store_shipping_rates').select('wilaya_code,wilaya_name,delivery_price').eq('store_id', storeId).eq('is_active', true).order('wilaya_code')
      if (!active) return
      if (ratesError) setError(ratesError.message)
      else setShippingRates((data ?? []) as ShippingRate[])
    }
    if (storeId) void loadShippingRates()
    return () => { active = false }
  }, [storeId])

  // Keep the delivery detail dialog usable on touch devices without scrolling the page behind it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load deliveries for the selected store.
    void loadData()
  }, [loadData])

  // Keep the delivery detail dialog usable on touch devices without scrolling the page behind it.
  useEffect(() => {
    if (!selected) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !showReturn) setSelected(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [selected, showReturn])

  const filtered = useMemo(() => deliveries.filter(d => {
    const text = (String(d.delivery_number) + ' ' + (d.recipient_name || '') + ' ' + (d.recipient_phone || '')).toLowerCase()
    const day = d.created_at.slice(0, 10)
    return text.includes(query.trim().toLowerCase()) && (statusFilter === 'all' || d.status === statusFilter) && (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo)
  }), [deliveries, query, statusFilter, dateFrom, dateTo])

  const stats = useMemo(() => ({
    total: deliveries.length,
    drafts: deliveries.filter(d => d.status === 'draft').length,
    confirmed: deliveries.filter(d => d.status === 'confirmed' || d.status === 'dispatched').length,
    partial: deliveries.filter(d => d.status === 'partially_returned').length,
    returned: deliveries.filter(d => d.status === 'returned').length,
  }), [deliveries])

  const deliveryAnalytics = useMemo(() => {
    const completed = deliveries.filter(d => ['confirmed', 'dispatched', 'partially_returned', 'returned'].includes(d.status))
    const completedIds = new Set(completed.map(d => d.id))
    const fees = completed.reduce((sum, d) => sum + (deliveryTariff(d.notes)?.price || 0), 0)
    const itemTotals = new Map<string, number>()
    let deliveredQuantity = 0
    let merchandiseValue = 0
    for (const item of deliveryItems) {
      if (!completedIds.has(item.delivery_id)) continue
      const quantity = Math.max(0, Number(item.quantity || 0))
      deliveredQuantity += quantity
      merchandiseValue += quantity * Number(item.unit_price || 0)
      itemTotals.set(item.variant_id, (itemTotals.get(item.variant_id) || 0) + quantity)
    }
    const topProducts = [...itemTotals.entries()].map(([variantId, quantity]) => {
      const variant = variants.find(v => v.id === variantId)
      const product = variant ? products.find(p => p.id === variant.product_id) : undefined
      return { name: product?.name || 'Article supprimé', variant: variant?.sku || '', quantity }
    }).sort((a, b) => b.quantity - a.quantity).slice(0, 5)
    const wilayaTotals = new Map<string, { name: string; count: number; fees: number }>()
    for (const delivery of completed) {
      const tariff = deliveryTariff(delivery.notes)
      if (!tariff) continue
      const current = wilayaTotals.get(tariff.code) || { name: tariff.wilaya, count: 0, fees: 0 }
      current.count += 1
      current.fees += tariff.price
      wilayaTotals.set(tariff.code, current)
    }
    const topWilayas = [...wilayaTotals.entries()].map(([code, value]) => ({ code, ...value })).sort((a, b) => b.count - a.count).slice(0, 5)
    return { fees, deliveredQuantity, merchandiseValue, completedCount: completed.length, topProducts, topWilayas }
  }, [deliveries, deliveryItems, variants, products])

  const variantById = (id: string) => variants.find(v => v.id === id)
  const productById = (id: string) => products.find(p => p.id === id)
  const available = (variantId: string, locationId: string) => stock[variantId + ':' + locationId] || 0

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines(current => current.map(line => line.key === key ? { ...line, ...patch } : line))
  }

  function resetForm() {
    setRecipientName(''); setRecipientPhone(''); setCustomerId(''); setAddress(''); setNotes(''); setSelectedWilaya('')
    setLines([{ key: 'line-' + Date.now(), variant_id: '', quantity: '1', unit_price: '', location_id: BOUTIQUE }])
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('')

    if (!recipientName.trim()) return setError('Le destinataire est obligatoire.')
    if (customerId && !customers.some(customer => customer.id === customerId)) {
      return setError('Le client sélectionné est invalide. Actualisez la liste.')
    }

    const valid = lines.filter(line => line.variant_id)
    if (!valid.length) return setError('Ajoutez au moins un article.')

    for (const line of valid) {
      const quantity = Number(line.quantity)
      const unitPrice = Number(line.unit_price)
      if (!variantById(line.variant_id)) return setError('Un article sélectionné n’est plus disponible. Actualisez la liste.')
      if (!Number.isSafeInteger(quantity) || quantity < 1) return setError('Les quantités doivent être des entiers positifs.')
      if (!Number.isFinite(unitPrice) || unitPrice < 0) return setError('Vérifiez les prix unitaires.')
      if (line.location_id !== BOUTIQUE && line.location_id !== RESERVE) return setError('Emplacement de stock invalide.')
    }

    // Le stock est contrôlé au moment de la confirmation, après le choix final Boutique / Réserve.

    setSaving(true)
    let createdDeliveryId: string | null = null
    const createdItemIds: string[] = []
    try {
      const { data: delivery, error: deliveryError } = await supabase.from('deliveries').insert({
        store_id: storeId, created_by: userId, customer_id: customerId || null,
        recipient_name: recipientName.trim(), recipient_phone: recipientPhone.trim() || null,
        delivery_address: address.trim() || null,
        notes: [notes.trim(), (() => { const rate = shippingRates.find(item => item.wilaya_code === selectedWilaya); return rate ? `Livraison: ${rate.wilaya_code} - ${rate.wilaya_name} | Tarif: ${Number(rate.delivery_price)} DZD` : '' })()].filter(Boolean).join(' · ') || null,
        status: 'draft',
      }).select('id').single()
      if (deliveryError) throw deliveryError
      if (!delivery?.id) throw new Error('Le brouillon a été créé sans identifiant retourné.')
      createdDeliveryId = delivery.id

      const allocationRows: Array<{
        store_id: string; delivery_id: string; delivery_item_id: string;
        location_id: string; storage_position_id: null;
        quantity_dispatched: number; quantity_returned: number;
      }> = []

      // Separate inserts preserve the exact stock source when a variant appears more than once.
      for (const line of valid) {
        const selectedVariant = variantById(line.variant_id)
        const { data: insertedItem, error: itemError } = await supabase.from('delivery_items').insert({
          store_id: storeId, delivery_id: delivery.id, variant_id: line.variant_id,
          quantity: Number(line.quantity), unit_price: Number(line.unit_price),
          unit_cost: Number(selectedVariant?.purchase_cost ?? 0),
        }).select('id').single()
        if (itemError) throw itemError
        if (!insertedItem?.id) throw new Error('Une ligne article a été créée sans identifiant retourné.')
        createdItemIds.push(insertedItem.id)
        allocationRows.push({
          store_id: storeId, delivery_id: delivery.id, delivery_item_id: insertedItem.id,
          location_id: line.location_id, storage_position_id: null,
          quantity_dispatched: Number(line.quantity), quantity_returned: 0,
        })
      }

      const { error: allocationError } = await supabase.from('delivery_item_allocations').insert(allocationRows)
      if (allocationError) throw allocationError

      setNotice('Brouillon enregistré. Aucun stock n’a été déduit.')
      setShowCreate(false); resetForm(); await loadData()
    } catch (e) {
      const originalMessage = getErrorMessage(e, 'Enregistrement impossible.')
      // Compensate only rows created by this attempt, in child-to-parent order.
      // No stock movements are written while a delivery remains a draft.
      if (createdDeliveryId) {
        const cleanupErrors: string[] = []
        const { error: allocationCleanupError } = await supabase.from('delivery_item_allocations').delete().eq('store_id', storeId).eq('delivery_id', createdDeliveryId)
        if (allocationCleanupError) cleanupErrors.push(allocationCleanupError.message)
        if (createdItemIds.length) {
          const { error: itemCleanupError } = await supabase.from('delivery_items').delete().eq('store_id', storeId).in('id', createdItemIds)
          if (itemCleanupError) cleanupErrors.push(itemCleanupError.message)
        }
        const { error: deliveryCleanupError } = await supabase.from('deliveries').delete().eq('store_id', storeId).eq('id', createdDeliveryId).eq('status', 'draft')
        if (deliveryCleanupError) cleanupErrors.push(deliveryCleanupError.message)
        setError(cleanupErrors.length
          ? originalMessage + ' Le nettoyage automatique est incomplet : ' + cleanupErrors.join(' · ') + '. Vérifiez ce brouillon avant toute nouvelle tentative.'
          : originalMessage + ' Les lignes créées pendant cette tentative ont été nettoyées.')
      } else {
        setError(originalMessage)
      }
    } finally { setSaving(false) }
  }

  async function beginConfirmDispatch(delivery: Delivery) {
    setShowReturn(false)
    await openDetails(delivery)
    setShowDispatchConfirm(true)
  }

  async function confirmDispatch(delivery: Delivery) {
    if (delivery.status !== 'draft') {
      setError('Seul un bon en brouillon peut être confirmé. Actualisez la liste.')
      return
    }
    if (saving) return
    const sources = items.map(item => ({
      delivery_item_id: item.id,
      location_id: dispatchSources[item.id] || item.allocations[0]?.location_id || BOUTIQUE,
    }))
    if (!sources.length) return setError('Chargez les articles du bon avant de confirmer.')
    for (const item of items) {
      const source = sources.find(x => x.delivery_item_id === item.id)?.location_id || BOUTIQUE
      if (source !== BOUTIQUE && source !== RESERVE) return setError('Emplacement de sortie invalide.')
      if (available(item.variant_id, source) < item.quantity) {
        const sourceName = source === RESERVE ? 'Réserve' : 'Boutique'
        return setError(`Stock insuffisant pour ${item.variant?.sku || 'un article'} dans ${sourceName}. Choisissez l'autre emplacement si le stock y est disponible.`)
      }
    }
    if (!window.confirm(uiText('Confirmer la sortie du BL-' + delivery.delivery_number + ' avec les emplacements sélectionnés ? Le stock sera déduit de chaque emplacement.'))) return
    setSaving(true); setError(''); setNotice('')
    try {
      const keyStorage = `stylepro:idempotency:confirm-delivery-sources:${storeId}:${delivery.id}`
      const key = localStorage.getItem(keyStorage) || crypto.randomUUID()
      localStorage.setItem(keyStorage, key)
      if (!navigator.onLine) {
        await enqueueSyncOperation({
          idempotency_key: key, dedupe_key: `delivery-confirm:${delivery.id}`,
          store_id: storeId, table_name: 'deliveries', record_id: delivery.id,
          operation: 'upsert', payload: { delivery_id: delivery.id, sources },
        })
        setNotice('Confirmation BL-' + delivery.delivery_number + ' mise en attente. Les sources choisies seront appliquées et le stock déduit à la reconnexion.')
        setShowDispatchConfirm(false)
      } else {
        const { error: rpcError } = await supabase.rpc('confirm_delivery_with_sources_idempotent', {
          p_delivery_id: delivery.id, p_idempotency_key: key, p_sources: sources,
        })
        if (rpcError) throw rpcError
        localStorage.removeItem(keyStorage)
        setNotice('Sortie BL-' + delivery.delivery_number + ' confirmée. Le stock a été déduit des emplacements sélectionnés.')
        setShowDispatchConfirm(false)
        await loadData()
        if (selected?.id === delivery.id) await openDetails(delivery)
      }
    } catch (e) { setError(getErrorMessage(e, 'Confirmation impossible.')) }
    finally { setSaving(false) }
  }

  async function openDetails(delivery: Delivery) {
    setSelected(delivery); setDetailLoading(true); setError(''); setShowReturn(false)
    try {
      const { data: rows, error: itemError } = await supabase.from('delivery_items').select('id,delivery_id,variant_id,quantity,unit_price').eq('store_id', storeId).eq('delivery_id', delivery.id)
      if (itemError) throw itemError
      const ids = (rows || []).map(row => row.id)
      const allocationResult = ids.length ? await supabase.from('delivery_item_allocations').select('id,delivery_item_id,location_id,storage_position_id,quantity_dispatched,quantity_returned').eq('store_id', storeId).in('delivery_item_id', ids) : { data: [], error: null }
      if (allocationResult.error) throw allocationResult.error
      const loadedItems = (rows || []).map(row => {
        const v = variants.find(x => x.id === row.variant_id) || null
        return { ...row, variant: v, product: v ? productById(v.product_id) || null : null, allocations: (allocationResult.data || []).filter(a => a.delivery_item_id === row.id) as Allocation[] }
      }) as Item[]
      setItems(loadedItems)
      setDispatchSources(Object.fromEntries(loadedItems.map(item => [item.id, item.allocations[0]?.location_id || BOUTIQUE])))
    } catch (e) { setError(getErrorMessage(e, 'Détail impossible à charger.')) }
    finally { setDetailLoading(false) }
  }

  function beginReturn() {
    const draft = items.map(item => {
      const dispatched = item.allocations.reduce((s, a) => s + Number(a.quantity_dispatched), 0)
      const returned = item.allocations.reduce((s, a) => s + Number(a.quantity_returned), 0)
      return { delivery_item_id: item.id, quantity: String(Math.max(0, dispatched - returned)), condition: 'new' as const, location_id: item.allocations[0]?.location_id || BOUTIQUE, storage_position_id: '' }
    }).filter(l => Number(l.quantity) > 0)
    setReturnLines(draft); setReturnReason(''); setReturnNotes(''); setShowDispatchConfirm(false); setShowReturn(true)
  }

  async function submitReturn(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    if (returnSaving) return
    if (!['confirmed', 'dispatched', 'partially_returned'].includes(selected.status)) {
      return setError('Ce bon ne peut pas recevoir de retour dans son état actuel.')
    }

    for (const line of returnLines) {
      const quantity = Number(line.quantity)
      if (!Number.isFinite(quantity) || quantity < 0 || (quantity > 0 && !Number.isSafeInteger(quantity))) {
        return setError('Les quantités de retour doivent être des entiers positifs ou zéro.')
      }
      if (quantity > 0 && !['new', 'damaged', 'defective'].includes(line.condition)) {
        return setError('État de retour invalide.')
      }
      if (quantity > 0 && line.condition === 'new') {
        if (line.location_id !== BOUTIQUE && line.location_id !== RESERVE) {
          return setError('Destination de retour invalide.')
        }
        if (line.storage_position_id) {
          const position = positions.find(p => p.id === line.storage_position_id)
          if (line.location_id !== RESERVE || !position || position.location_id !== RESERVE) {
            return setError('La position choisie ne correspond pas à la réserve.')
          }
        }
      }
    }

    const payload = returnLines.filter(l => Number(l.quantity) > 0).map(l => ({
      delivery_item_id: l.delivery_item_id, quantity: Number(l.quantity), condition: l.condition,
      location_id: l.condition === 'new' ? l.location_id : null,
      storage_position_id: l.condition === 'new' && l.location_id === RESERVE && l.storage_position_id ? l.storage_position_id : null,
    }))
    if (!payload.length) return setError('Saisissez une quantité à retourner.')
    for (const l of payload) {
      const item = items.find(i => i.id === l.delivery_item_id)
      if (!item) return setError('Une ligne de retour ne correspond pas à ce bon.')
      const dispatched = item.allocations.reduce((s, a) => s + Number(a.quantity_dispatched), 0)
      const returned = item.allocations.reduce((s, a) => s + Number(a.quantity_returned), 0)
      if (!Number.isSafeInteger(l.quantity) || l.quantity < 1 || l.quantity > dispatched - returned) return setError('Quantité invalide ou supérieure au reste retournable.')
    }
    setReturnSaving(true); setError(''); setNotice('')
    try {
      const { error: rpcError } = await supabase.rpc('return_delivery_items', {
        p_delivery_id: selected.id, p_items: payload,
        p_reason: returnReason.trim() || null, p_notes: returnNotes.trim() || null,
      })
      if (rpcError) throw rpcError
      setNotice('Retour enregistré. Les articles neufs ont été réintégrés selon la destination choisie.')
      setShowReturn(false); await loadData(); await openDetails(selected)
    } catch (e) { setError(getErrorMessage(e, 'Retour impossible.')) }
    finally { setReturnSaving(false) }
  }

  const selectedReturns = returns.filter(r => r.delivery_id === selected?.id)
  const total = items.reduce((s, item) => s + Number(item.quantity) * Number(item.unit_price), 0)
  const selectedTariff = deliveryTariff(selected?.notes || null)
  const draftTariff = shippingRates.find(rate => rate.wilaya_code === selectedWilaya)
  const grandTotal = total + (selectedTariff?.price || 0)

  function printDelivery() {
    if (!selected) return
    const thermal = deliveryPrintFormat === 'thermal' || (deliveryPrintFormat === 'system' && localStorage.getItem('stylepro-print-size') === '80mm')
    const rows = items.map(item => {
      const allocations = item.allocations.map(allocation => `${allocation.location_id === RESERVE ? 'Réserve' : 'Boutique'} : ${allocation.quantity_dispatched} sorti / ${allocation.quantity_returned} retourné`).join('<br>')
      const name = escapePrintHtml(item.product?.name || 'Article')
      const variant = escapePrintHtml([item.variant?.size,item.variant?.color].filter(Boolean).join(' / '))
      const sku = escapePrintHtml(item.variant?.sku || '—')
      if (thermal) return `<tr><td><strong>${name}</strong><br><small>PU : ${escapePrintHtml(money(item.unit_price))}</small><br><small>Réf. : ${sku} · ${variant || 'Standard'}</small><br><small>${escapePrintHtml(allocations || '—')}</small></td><td style="text-align:center">${item.quantity}</td><td style="text-align:right">${escapePrintHtml(money(item.quantity * item.unit_price))}</td></tr>`
      return `<tr><td>${name}<br><small>${variant}</small></td><td>${sku}</td><td>${item.quantity}</td><td>${escapePrintHtml(money(item.unit_price))}</td><td>${escapePrintHtml(money(item.quantity * item.unit_price))}</td><td>${escapePrintHtml(allocations || '—')}</td></tr>`
    }).join('')
    const table = thermal
      ? `<table><thead><tr><th>Article / détail</th><th>Qté</th><th>Total</th></tr></thead><tbody>${rows || '<tr><td colspan="3">Aucun article.</td></tr>'}</tbody></table>`
      : `<table><thead><tr><th>Article / variante</th><th>Référence</th><th>Qté</th><th>Prix unitaire</th><th>Total</th><th>Sortie / Retour</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Aucun article enregistré sur ce bon.</td></tr>'}</tbody></table>`
    const content = `<div class="summary-grid">
      <div class="summary-card"><span>Bon de livraison</span><strong>BL-${escapePrintHtml(selected.delivery_number)}</strong></div>
      <div class="summary-card"><span>Statut</span><strong>${escapePrintHtml(statusLabel(selected.status))}</strong></div>
    </div>
    <p><strong>Destinataire :</strong> ${escapePrintHtml(selected.recipient_name || '—')}</p>
    <p><strong>Téléphone :</strong> ${escapePrintHtml(selected.recipient_phone || '—')}</p>
    <p><strong>Adresse :</strong> ${escapePrintHtml(selected.delivery_address || '—')}</p>
    <p><strong>Date :</strong> ${escapePrintHtml(dateLabel(selected.created_at))}</p>
    ${table}
    <h2 style="text-align:right">Total articles : ${escapePrintHtml(money(total))}</h2>
    ${deliveryTariff(selected.notes) ? `<p style="text-align:right"><strong>Livraison ${escapePrintHtml(deliveryTariff(selected.notes)?.wilaya || '')} : ${escapePrintHtml(money(deliveryTariff(selected.notes)?.price || 0))}</strong></p><h2 style="text-align:right">Total avec livraison : ${escapePrintHtml(money(total + (deliveryTariff(selected.notes)?.price || 0)))}</h2>` : ''}
    ${selected.notes ? `<p><strong>Observations :</strong> ${escapePrintHtml(selected.notes)}</p>` : ''}
    ${thermal ? '' : '<p style="margin-top:28px"><strong>Signature du destinataire :</strong> ____________________________________</p>'}`
    const opened = openPrintPreview({ title: 'Bon de livraison', storeName, subtitle: `BL-${selected.delivery_number} · ${dateLabel(selected.created_at)} · ${statusLabel(selected.status)}`, content, format: thermal ? 'thermal' : 'auto' })
    if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du bon.')
  }

  return <div className="livraison-page">
    <div className="livraison-header"><div><span className="livraison-eyebrow">LOGISTIQUE & EXPÉDITION</span><h1><Truck size={27} /> Gestion des livraisons</h1><p>Préparation des bons, suivi des sorties et gestion des retours.</p></div>
      <div className="livraison-header-actions"><button className="livraison-btn secondary" onClick={() => void loadData()} disabled={loading}><RefreshCw size={16} /> Actualiser</button><button className="livraison-btn primary" onClick={() => { setShowCreate(v => !v); setError(''); setNotice('') }}><Plus size={17} /> Nouveau bon</button></div></div>
    {error && <div className="livraison-alert error"><AlertCircle size={17} />{error}<button onClick={() => setError('')}><X size={15} /></button></div>}
    {notice && <div className="livraison-alert success"><CheckCircle2 size={17} />{notice}<button onClick={() => setNotice('')}><X size={15} /></button></div>}
    <div className="livraison-dashboard">
      <Kpi icon={<ClipboardList />} label="Bons enregistrés" value={stats.total} /><Kpi icon={<Clock3 />} label="Brouillons" value={stats.drafts} /><Kpi icon={<Package />} label="Sorties confirmées" value={stats.confirmed} /><Kpi icon={<RotateCcw />} label="Retours partiels" value={stats.partial} /><Kpi icon={<CheckCircle2 />} label="Retours complets" value={stats.returned} />
    </div>

    <section className="livraison-analytics">
      <div className="livraison-analytics-heading"><div><span className="livraison-eyebrow">APERÇU COMMERCIAL</span><h2>Tableau de bord des livraisons</h2><p>Indicateurs calculés à partir des bons dont la sortie est confirmée.</p></div><span className="livraison-analytics-period">{deliveryAnalytics.completedCount} livraison(s) confirmée(s)</span></div>
      <div className="livraison-analytics-kpis">
        <Kpi icon={<Truck />} label="Frais de livraison" value={money(deliveryAnalytics.fees)} />
        <Kpi icon={<Package />} label="Articles livrés" value={deliveryAnalytics.deliveredQuantity} />
        <Kpi icon={<ClipboardList />} label="Valeur des articles" value={money(deliveryAnalytics.merchandiseValue)} />
        <Kpi icon={<CheckCircle2 />} label="Bons confirmés" value={deliveryAnalytics.completedCount} />
      </div>
      <div className="livraison-analytics-grid">
        <div className="livraison-analytics-panel"><h3><Package size={17}/> Articles les plus livrés</h3>{deliveryAnalytics.topProducts.length ? <ol>{deliveryAnalytics.topProducts.map((item, index) => <li key={item.variant + item.name}><span className="livraison-rank">{index + 1}</span><span className="livraison-analytics-name"><strong>{item.name}</strong><small>{item.variant || 'Toutes variantes'}</small></span><b>{item.quantity} unité(s)</b></li>)}</ol> : <p className="livraison-analytics-empty">Les statistiques apparaîtront après confirmation des premières sorties.</p>}</div>
        <div className="livraison-analytics-panel"><h3><MapPin size={17}/> Wilayas les plus desservies</h3>{deliveryAnalytics.topWilayas.length ? <ol>{deliveryAnalytics.topWilayas.map((item, index) => <li key={item.code}><span className="livraison-rank">{index + 1}</span><span className="livraison-analytics-name"><strong>{item.name}</strong><small>Code {item.code}</small></span><b>{item.count} BL · {money(item.fees)}</b></li>)}</ol> : <p className="livraison-analytics-empty">Aucune livraison confirmée avec tarif de wilaya enregistré.</p>}</div>
      </div>
    </section>

    {showCreate && <section className="livraison-card">
      <div className="livraison-section-heading"><div><span className="livraison-eyebrow">NOUVELLE EXPÉDITION</span><h2>Créer un bon de livraison</h2></div><button className="livraison-icon-btn" onClick={() => setShowCreate(false)}><X /></button></div>
      <form onSubmit={saveDraft}>
        <div className="livraison-form-grid">
          <label>Destinataire *<input required value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder="Nom du destinataire" /></label>
          <label>Client enregistré<select value={customerId} onChange={e => { setCustomerId(e.target.value); const c = customers.find(x => x.id === e.target.value); if (c) { setRecipientName(c.full_name); setRecipientPhone(c.phone || '') } }}><option value="">Saisie libre</option>{customers.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
          <label>Téléphone<input value={recipientPhone} onChange={e => setRecipientPhone(e.target.value)} placeholder="05 / 06 / 07…" /></label>
          <label>Wilaya de livraison<select value={selectedWilaya} onChange={e => setSelectedWilaya(e.target.value)}><option value="">Choisir une wilaya</option>{shippingRates.map(rate => <option key={rate.wilaya_code} value={rate.wilaya_code}>{rate.wilaya_code} - {rate.wilaya_name}</option>)}</select></label>
          {selectedWilaya && (() => { const rate = shippingRates.find(item => item.wilaya_code === selectedWilaya); return rate ? <div className="livraison-hint">Frais de livraison : <strong>{money(Number(rate.delivery_price))}</strong></div> : null })()}
          <label className="full">Adresse de livraison<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Adresse complète" /></label>
          <label className="full">Notes<textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></label>
        </div>
        <div className="livraison-section-heading compact"><h3>Articles à livrer</h3><span>{lines.length} ligne(s)</span></div>
        <div className="livraison-lines">{lines.map((line, index) => {
          const v = variantById(line.variant_id)
          const qty = Number(line.quantity || 0)
          return <div className="livraison-line" key={line.key}><div className="line-number">{index + 1}</div>
            <label className="product-field">Article / variante<select required value={line.variant_id} onChange={e => { const selectedVariant = variantById(e.target.value); updateLine(line.key, { variant_id: e.target.value, unit_price: selectedVariant ? String(selectedVariant.sale_price) : '' }) }}><option value="">Choisir un article</option>{variants.map(item => <option key={item.id} value={item.id}>{productById(item.product_id)?.name || 'Article'} — {item.sku} {item.size || ''} {item.color || ''}</option>)}</select>{v && <div className="livraison-stock-breakdown" aria-live="polite"><small>SKU {v.sku}</small><div><span className="livraison-stock-pill boutique">Boutique <strong>{available(v.id, BOUTIQUE)}</strong></span><span className="livraison-stock-pill reserve">Réserve <strong>{available(v.id, RESERVE)}</strong></span><span className="livraison-stock-total">Total <strong>{available(v.id, BOUTIQUE) + available(v.id, RESERVE)}</strong></span></div></div>}</label>
            <label>Source prévue (modifiable à la confirmation)<select value={line.location_id} onChange={e => updateLine(line.key, { location_id: e.target.value })}><option value={BOUTIQUE}>Boutique</option><option value={RESERVE}>Réserve</option></select></label>
            <label>Quantité<input type="number" min="1" step="1" required value={line.quantity} onChange={e => updateLine(line.key, { quantity: e.target.value })} /></label>
            <label>Prix unitaire (DA)<input type="number" min="0" step="1" required value={line.unit_price} onChange={e => updateLine(line.key, { unit_price: e.target.value })} /></label>
            <div className="line-total"><small>Total ligne</small><strong>{money(qty * Number(line.unit_price || 0))}</strong></div>
            <button type="button" className="livraison-icon-btn danger" onClick={() => setLines(current => current.length > 1 ? current.filter(x => x.key !== line.key) : current)}><Trash2 size={17} /></button>
          </div>
        })}</div>
        <div className="livraison-form-footer"><button type="button" className="livraison-btn secondary" onClick={() => setLines(current => [...current, { key: 'line-' + Date.now(), variant_id: '', quantity: '1', unit_price: '', location_id: BOUTIQUE }])}><Plus size={16} /> Ajouter une ligne</button><div className="livraison-total">Total avec livraison <strong>{money(lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unit_price || 0), 0) + Number(draftTariff?.delivery_price || 0))}</strong>{draftTariff && <small>Dont livraison {draftTariff.wilaya_name} : {money(Number(draftTariff.delivery_price))}</small>}</div><button className="livraison-btn primary" disabled={saving}>{saving ? <RefreshCw className="spin" size={16} /> : <ClipboardList size={16} />} Enregistrer en brouillon</button></div>
        <p className="livraison-hint">Le brouillon ne déduit pas le stock. La déduction intervient uniquement après confirmation de la sortie.</p>
      </form>
    </section>}

    <section className="livraison-card">
      <div className="livraison-section-heading"><div><span className="livraison-eyebrow">SUIVI OPÉRATIONNEL</span><h2>Historique des bons</h2></div><span className="livraison-count">{filtered.length} résultat(s)</span></div>
      <div className="livraison-filters"><label className="livraison-search"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="BL, destinataire, téléphone…" /></label>
        <label><Filter size={15} /><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">Tous les statuts</option><option value="draft">Brouillons</option><option value="confirmed">Confirmés</option><option value="dispatched">Expédiés</option><option value="partially_returned">Retours partiels</option><option value="returned">Retournés</option><option value="failed">Échecs</option></select></label>
        <label>Du <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></label><label>Au <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></label>
      </div>
      {loading ? <div className="livraison-empty"><RefreshCw className="spin" /> Chargement…</div> : filtered.length === 0 ? <div className="livraison-empty"><Package size={30} /><strong>Aucun bon trouvé</strong><span>Modifiez les filtres ou créez un bon.</span></div> :
        <div className="livraison-table-wrap"><table className="livraison-table"><thead><tr><th>N° bon</th><th>Date</th><th>Destinataire</th><th>Contact</th><th>Statut</th><th>Actions</th></tr></thead><tbody>{filtered.map(d => <tr key={d.id}><td><strong>BL-{d.delivery_number}</strong></td><td>{dateLabel(d.created_at)}</td><td>{d.recipient_name || '—'}</td><td>{d.recipient_phone || '—'}</td><td><span className={'livraison-status ' + statusClass(d.status)}>{statusLabel(d.status)}</span></td><td className="livraison-actions"><button className="livraison-icon-btn" title="Détail" onClick={() => void openDetails(d)}><Eye size={17} /></button>{d.status === 'draft' && <button className="livraison-btn small primary" disabled={saving} onClick={() => void beginConfirmDispatch(d)}><CheckCircle2 size={15} /> Confirmer sortie</button>}</td></tr>)}</tbody></table></div>}
    </section>

    <ShipmentsPanel storeId={storeId} canEdit={canEditShipments} refreshKey={deliveries} currency={currency} />

    {selected && <div className="livraison-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setSelected(null) }}><section className="livraison-modal" role="dialog" aria-modal="true" aria-labelledby="livraison-dialog-title">
      <div className="livraison-section-heading"><div><span className="livraison-eyebrow">DOCUMENT DE LIVRAISON</span><h2 id="livraison-dialog-title">BL-{selected.delivery_number}</h2></div><button className="livraison-icon-btn" onClick={() => setSelected(null)}><X /></button></div>
      <div className="livraison-detail-top"><div><User size={16} /><span><small>Destinataire</small><strong>{selected.recipient_name || '—'}</strong></span></div><div><Phone size={16} /><span><small>Téléphone</small><strong>{selected.recipient_phone || '—'}</strong></span></div><div><MapPin size={16} /><span><small>Adresse</small><strong>{selected.delivery_address || '—'}</strong></span></div><div><Clock3 size={16} /><span><small>Date</small><strong>{dateLabel(selected.created_at)}</strong></span></div></div>
      {detailLoading ? <div className="livraison-empty"><RefreshCw className="spin" /> Chargement du détail…</div> : <>
        <div className="livraison-table-wrap"><table className="livraison-table"><thead><tr><th>Article</th><th>SKU / Variante</th><th>Qté</th><th>Prix unit.</th><th>Total</th><th>Sortie / Retour</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td>{item.product?.name || 'Article'}</td><td>{item.variant?.sku || '—'} {item.variant?.size || ''} {item.variant?.color || ''}</td><td>{item.quantity}</td><td>{money(item.unit_price)}</td><td>{money(item.quantity * item.unit_price)}</td><td>{item.allocations.map(a => <small key={a.id} className="allocation-note">{a.location_id === RESERVE ? 'Réserve' : 'Boutique'} : {a.quantity_dispatched} sorti / {a.quantity_returned} retourné</small>)}</td></tr>)}</tbody></table></div>
        <div className="livraison-detail-total"><span>Total avec livraison{selectedTariff ? ` · ${selectedTariff.wilaya}` : ''} </span><strong>{money(grandTotal)}</strong></div>
        {selected.notes && <p className="livraison-hint">Notes : {selected.notes}</p>}
        {selectedReturns.length > 0 && <div className="livraison-return-history"><h3>Historique des retours</h3>{selectedReturns.map(r => <div key={r.id}><strong>Retour #{r.return_number}</strong><span>{dateLabel(r.created_at)} · {r.reason || 'Sans motif'}</span></div>)}</div>}
        {showDispatchConfirm && selected.status === 'draft' && <form className="livraison-return-panel" onSubmit={event => { event.preventDefault(); void confirmDispatch(selected) }}><div className="livraison-section-heading compact"><h3>Choisir la source de sortie</h3><button type="button" className="livraison-icon-btn" onClick={() => setShowDispatchConfirm(false)}><X size={16} /></button></div><p className="livraison-hint">Pour chaque article, choisissez le stock à déduire : Boutique ou Réserve. La confirmation vérifie le stock et applique toutes les sorties en une seule opération.</p>
          {items.map(item => { const source = dispatchSources[item.id] || item.allocations[0]?.location_id || BOUTIQUE; return <div className="livraison-return-line" key={item.id}><strong>{item.product?.name || 'Article'} · {item.variant?.sku || ''}</strong><small>Quantité à sortir : {item.quantity}</small><label>Sortir depuis<select value={source} onChange={e => setDispatchSources(current => ({ ...current, [item.id]: e.target.value }))}><option value={BOUTIQUE}>Boutique — disponible : {available(item.variant_id, BOUTIQUE)}</option><option value={RESERVE}>Réserve — disponible : {available(item.variant_id, RESERVE)}</option></select></label><small>Stock disponible dans la source choisie : {available(item.variant_id, source)}</small></div> })}
          <div className="livraison-form-footer"><button type="button" className="livraison-btn secondary" onClick={() => setShowDispatchConfirm(false)}>Annuler</button><button className="livraison-btn primary" disabled={saving || items.length === 0 || items.some(item => available(item.variant_id, dispatchSources[item.id] || item.allocations[0]?.location_id || BOUTIQUE) < item.quantity)}>{saving ? <RefreshCw className="spin" size={16} /> : <CheckCircle2 size={16} />} Confirmer la sortie</button></div>
        </form>}
        {showReturn && <form className="livraison-return-panel" onSubmit={submitReturn}><div className="livraison-section-heading compact"><h3>Enregistrer un retour</h3><button type="button" className="livraison-icon-btn" onClick={() => setShowReturn(false)}><X size={16} /></button></div>
          {returnLines.map(line => { const item = items.find(x => x.id === line.delivery_item_id)!; const max = item.allocations.reduce((s, a) => s + Number(a.quantity_dispatched) - Number(a.quantity_returned), 0)
            return <div className="livraison-return-line" key={line.delivery_item_id}><strong>{item.product?.name || 'Article'} · {item.variant?.sku || ''}</strong><small>Reste retournable : {max}</small>
              <label>Quantité<input type="number" min="0" max={max} step="1" value={line.quantity} onChange={e => setReturnLines(current => current.map(x => x.delivery_item_id === line.delivery_item_id ? { ...x, quantity: e.target.value } : x))} /></label>
              <label>État<select value={line.condition} onChange={e => setReturnLines(current => current.map(x => x.delivery_item_id === line.delivery_item_id ? { ...x, condition: e.target.value as ReturnLine['condition'] } : x))}><option value="new">Neuf / revendable</option><option value="damaged">Endommagé</option><option value="defective">Défectueux</option></select></label>
              {line.condition === 'new' && <p className="livraison-hint">Réintégration automatique dans l'emplacement d'origine : <strong>{line.location_id === RESERVE ? 'Réserve' : 'Boutique'}</strong>.</p>}
              {line.condition !== 'new' && <p className="livraison-hint">Enregistré sans réintégration dans le stock vendable.</p>}
            </div>
          })}
          <label>Motif<input value={returnReason} onChange={e => setReturnReason(e.target.value)} placeholder="Motif du retour" /></label><label>Observations<textarea rows={2} value={returnNotes} onChange={e => setReturnNotes(e.target.value)} /></label>
          <div className="livraison-form-footer"><button type="button" className="livraison-btn secondary" onClick={() => setShowReturn(false)}>Annuler</button><button className="livraison-btn primary" disabled={returnSaving}>{returnSaving ? <RefreshCw className="spin" size={16} /> : <RotateCcw size={16} />} Valider le retour</button></div>
        </form>}
      </>}
      <div className="livraison-modal-footer">
        <label className="livraison-print-format">Format d'impression
          <select value={deliveryPrintFormat} onChange={e => setDeliveryPrintFormat(e.target.value as 'system' | 'thermal')}>
            <option value="system">Selon l’imprimante</option>
            <option value="thermal">Ticket thermique — 80 mm</option>
          </select>
        </label>
        <button className="livraison-btn secondary" onClick={printDelivery}><Printer size={16} /> Aperçu / Imprimer</button>
        {['confirmed','dispatched','partially_returned'].includes(selected.status) && !showReturn && <button className="livraison-btn primary" onClick={beginReturn}><RotateCcw size={16} /> Enregistrer un retour</button>}
        {selected.status === 'draft' && !showDispatchConfirm && <button className="livraison-btn primary" onClick={() => setShowDispatchConfirm(true)}><CheckCircle2 size={16} /> Choisir source / confirmer</button>}
      </div>
    </section></div>}

  </div>
}

function Kpi({ icon, label, value }: { icon: ReactNode; label: string; value: number | string }) {
  return <div className="livraison-kpi"><div className="livraison-kpi-icon">{icon}</div><div><small>{label}</small><strong>{value}</strong></div></div>
}
