import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import {
  AlertCircle, Banknote, Camera, Check, ChevronDown, CreditCard, HandCoins, Layers, Lock, Minus, Package,
  Plus, Printer, Receipt, RefreshCw, ScanBarcode, ScanLine, ShoppingBag, SlidersHorizontal, Smartphone,
  Tag, Trash2, UserRound, Wallet, X,
} from 'lucide-react'
import CashRegisterPanel from './CashRegisterPanel'
import { colorSwatch } from './colorSwatch'
import './pos-terminal.css'

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
const bySize = (a: string, b: string) => {
  const [rankA, rankB] = [a, b].map(v => SIZE_ORDER.indexOf(v.toUpperCase()))
  return rankA >= 0 && rankB >= 0 ? rankA - rankB : a.localeCompare(b, undefined, { numeric: true })
}

export type PosPaymentMethod = 'cash' | 'card' | 'mixed' | 'credit'
export type PosReceipt = {
  /** null quand la vente est en attente de synchronisation (hors ligne). */
  sale_number: number | null
  total: number
  change: number
}

type Product = {
  id: string
  name: string
  active: boolean
  category_id?: string | null
  brand_id?: string | null
}
type Variant = {
  id: string
  product_id: string
  sku: string
  barcode: string | null
  qr_token: string | null
  size: string | null
  color: string | null
  sale_price: number
  min_stock: number
}
type CartItem = {
  variant_id: string
  name: string
  sku: string
  unit_price: number
  quantity: number
  stock: number
  size: string | null
  color: string | null
  discount_type: 'amount' | 'percent'
  discount_value: number
}
type CartLine = CartItem & { lineTotal: number; lineDiscount: number; promotionName: string | null }
type Option = { id: string; name: string }
type Customer = { id: string; full_name: string; phone: string | null }
type Tab = 'sale' | 'history' | 'session'

type Props = {
  storeId: string
  userId: string
  storeName: string
  currency: string
  products: Product[]
  variants: Variant[]
  stocks: Record<string, number>
  categories: Option[]
  brands: Option[]
  customers: Customer[]
  lines: CartLine[]
  onCartChange: (update: (cart: CartItem[]) => CartItem[]) => void
  onAdd: (variantId: string) => void
  /** Renvoie true si le code correspond à un article, ajouté ou non. */
  onScan: (code: string) => boolean
  subtotal: number
  discountTotal: number
  total: number
  customerId: string
  onCustomerChange: (id: string) => void
  paymentMethod: PosPaymentMethod
  onPaymentMethodChange: (method: PosPaymentMethod) => void
  cashReceived: string
  onCashReceivedChange: (value: string) => void
  cardValue: number
  changeValue: number
  remainingValue: number
  paymentReady: boolean
  dueDate: string
  onDueDateChange: (value: string) => void
  /** Points de fidélité du client choisi ; value à 0 quand le programme est éteint. */
  points: { balance: number; usable: number; used: number; value: number; amount: number }
  onUsePoints: (use: boolean) => void
  busy: boolean
  onCheckout: () => void
  receipt: PosReceipt | null
  receiptLoading: boolean
  onPrintReceipt: () => void
  onDismissReceipt: () => void
  error: string
  onDismissError: () => void
  sessionId: string | null
  onSessionChange: (id: string | null) => void
  onRefresh: () => void
  history: ReactNode
  onOpenHistory: () => void
  searchRef: RefObject<HTMLInputElement | null>
  scannerMessage: string
  cameraOpen: boolean
  cameraElementId: string
  onToggleCamera: () => void
  mobileConnected: boolean
  mobileQr: string
  mobileExpiresAt: string | null
  mobileBusy: boolean
  onToggleMobile: () => void
}

const PAGE_SIZE = 60
const ALL_METHODS = [
  { id: 'cash', label: 'Espèces', icon: Banknote },
  { id: 'card', label: 'Carte', icon: CreditCard },
  { id: 'mixed', label: 'Mixte', icon: Layers },
  { id: 'credit', label: 'Crédit', icon: HandCoins },
] as const

const amount = (value: number) => value.toLocaleString('fr-DZ', {
  minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  maximumFractionDigits: 2,
})

/** Billets probables : le total arrondi aux coupures supérieures. */
function suggestedCash(total: number): number[] {
  if (total <= 0) return []
  const rounded = [500, 1000, 2000, 5000, 10000].map(step => Math.ceil(total / step) * step)
  return [...new Set(rounded)].filter(value => value > total).sort((a, b) => a - b).slice(0, 3)
}

export default function PosTerminal(props: Props) {
  const {
    products, variants, stocks, categories, brands, customers, lines, onCartChange, onAdd, onScan,
    total, busy, onCheckout, sessionId, onSessionChange, searchRef, paymentMethod, paymentReady, receipt,
  } = props
  const [tab, setTab] = useState<Tab>('sale')
  const [sessionKnown, setSessionKnown] = useState(false)
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [brandId, setBrandId] = useState('')
  const [size, setSize] = useState('')
  const [color, setColor] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [pickerId, setPickerId] = useState<string | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [discountFor, setDiscountFor] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [customerOpen, setCustomerOpen] = useState(false)
  const [customerQuery, setCustomerQuery] = useState('')
  // Le scan lancé depuis l'en-tête doit montrer la caméra, quel que soit l'onglet affiché.
  const [cameraWasOpen, setCameraWasOpen] = useState(props.cameraOpen)
  if (cameraWasOpen !== props.cameraOpen) {
    setCameraWasOpen(props.cameraOpen)
    if (props.cameraOpen) {
      setTab('sale')
      setCartOpen(false)
    }
  }
  const previousSession = useRef<string | null | undefined>(undefined)

  // Doit rester stable : CashRegisterPanel recharge la session quand ce callback change.
  const handleSession = useCallback((id: string | null) => {
    if (previousSession.current === null && id) setTab('sale')
    previousSession.current = id
    setSessionKnown(true)
    onSessionChange(id)
  }, [onSessionChange])

  const deferredQuery = useDeferredValue(query)
  const groups = useMemo(() => {
    const productById = new Map(products.filter(p => p.active).map(p => [p.id, p]))
    const words = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const byProduct = new Map<string, { product: Product; variants: Variant[] }>()
    for (const variant of variants) {
      const product = productById.get(variant.product_id)
      if (!product) continue
      if (categoryId && product.category_id !== categoryId) continue
      if (brandId && product.brand_id !== brandId) continue
      if (size && variant.size !== size) continue
      if (color && variant.color !== color) continue
      const haystack = [product.name, variant.sku, variant.barcode, variant.qr_token, variant.size, variant.color]
        .filter(Boolean).join(' ').toLowerCase()
      if (!words.every(word => haystack.includes(word))) continue
      const group = byProduct.get(product.id)
      if (group) group.variants.push(variant)
      else byProduct.set(product.id, { product, variants: [variant] })
    }
    const inStock = (group: { variants: Variant[] }) => group.variants.some(v => (stocks[v.id] ?? 0) > 0)
    return [...byProduct.values()].sort((a, b) =>
      Number(inStock(b)) - Number(inStock(a)) || a.product.name.localeCompare(b.product.name))
  }, [products, variants, stocks, deferredQuery, categoryId, brandId, size, color])

  const usedCategories = useMemo(() => {
    const used = new Set(products.filter(p => p.active).map(p => p.category_id))
    return categories.filter(category => used.has(category.id))
  }, [products, categories])
  const sizes = useMemo(() => [...new Set(variants.map(v => v.size).filter((v): v is string => Boolean(v)))].sort(), [variants])
  const colors = useMemo(() => [...new Set(variants.map(v => v.color).filter((v): v is string => Boolean(v)))].sort(), [variants])

  const pickerProduct = pickerId ? products.find(p => p.id === pickerId) : undefined
  const pickerVariants = pickerId
    ? variants.filter(v => v.product_id === pickerId).sort((a, b) => bySize(a.size ?? '', b.size ?? ''))
    : []
  const quantityByVariant = new Map(lines.map(line => [line.variant_id, line.quantity]))
  const itemCount = lines.reduce((n, line) => n + line.quantity, 0)
  const activeFilters = [brandId, size, color].filter(Boolean).length
  const customer = customers.find(c => c.id === props.customerId)
  const customerMatches = customers.filter(c =>
    `${c.full_name} ${c.phone ?? ''}`.toLowerCase().includes(customerQuery.trim().toLowerCase())).slice(0, 6)
  const sessionClosed = sessionKnown && !sessionId
  const canCheckout = !busy && lines.length > 0 && Boolean(sessionId) && paymentReady

  useEffect(() => {
    if (tab !== 'sale') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F2') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (event.key === 'F9') {
        event.preventDefault()
        if (!event.repeat && canCheckout) onCheckout()
        return
      }
      if (event.key === 'Escape') {
        setPickerId(null)
        setCartOpen(false)
        return
      }
      // Une douchette tape comme un clavier : ses caractères vont toujours dans la recherche,
      // même après un clic sur un article (sinon son « Entrée » recliquerait sur cet article).
      const target = event.target as HTMLElement | null
      const typing = target?.closest('input,textarea,select,[contenteditable="true"]')
      if (!typing && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        setPickerId(null)
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [tab, canCheckout, onCheckout, searchRef])

  function changeFilter(set: (value: string) => void, value: string) {
    set(value)
    setLimit(PAGE_SIZE)
  }
  function resetFilters() {
    setQuery('')
    setCategoryId('')
    setBrandId('')
    setSize('')
    setColor('')
    setLimit(PAGE_SIZE)
  }
  function submitSearch() {
    const code = query.trim()
    if (!code) return
    // `groups` peut dater d'une frappe : il ne sert que s'il correspond au texte affiché.
    const only = deferredQuery === query && groups.length === 1 ? groups[0] : null
    if (only && !hasExactCode(code)) {
      if (only.variants.length === 1) {
        onAdd(only.variants[0].id)
        setQuery('')
      } else setPickerId(only.product.id)
      return
    }
    if (onScan(code)) setQuery('')
    else searchRef.current?.select()
  }
  function hasExactCode(code: string) {
    const normalized = code.toLowerCase()
    return variants.some(v => [v.sku, v.barcode, v.qr_token].some(value => value?.trim().toLowerCase() === normalized))
  }
  function openProduct(group: { product: Product; variants: Variant[] }) {
    if (group.variants.length === 1) onAdd(group.variants[0].id)
    else setPickerId(group.product.id)
  }
  function setQuantity(id: string, delta: number) {
    onCartChange(cart => cart.flatMap(item => {
      if (item.variant_id !== id) return [item]
      const quantity = Math.min(item.quantity + delta, item.stock)
      return quantity > 0 ? [{ ...item, quantity }] : []
    }))
  }
  function setDiscount(id: string, type: 'amount' | 'percent', raw: string) {
    onCartChange(cart => cart.map(item => {
      if (item.variant_id !== id) return item
      const value = Math.min(type === 'percent' ? 100 : item.unit_price, Math.max(0, Number(raw) || 0))
      return { ...item, discount_type: type, discount_value: value }
    }))
  }
  function openHistory() {
    setTab('history')
    props.onOpenHistory()
  }

  return (
    <section className="caisse">
      <header className="caisse-bar">
        <div className="caisse-tabs" role="tablist" aria-label="Sections de la caisse">
          <button type="button" role="tab" aria-selected={tab === 'sale'} onClick={() => setTab('sale')}>
            <ShoppingBag size={17} /><span>Vente</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'history'} onClick={openHistory}>
            <Receipt size={17} /><span>Factures</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'session'} onClick={() => setTab('session')}>
            <Wallet size={17} /><span>Tiroir-caisse</span>
            {sessionKnown && <i className={sessionId ? 'caisse-dot is-open' : 'caisse-dot'} title={sessionId ? 'Caisse ouverte' : 'Caisse fermée'} />}
          </button>
        </div>
        <button type="button" className="caisse-icon-button" onClick={props.onRefresh} disabled={busy} aria-label="Actualiser" title="Actualiser">
          <RefreshCw size={17} />
        </button>
      </header>

      {props.error && (
        <div className="caisse-error" role="alert">
          <AlertCircle size={18} /><span>{props.error}</span>
          <button type="button" onClick={props.onDismissError} aria-label="Fermer"><X size={16} /></button>
        </div>
      )}

      {/* Toujours monté : c'est ce panneau qui retrouve la session de caisse active. */}
      <div hidden={tab !== 'session'}>
        <CashRegisterPanel storeId={props.storeId} userId={props.userId} currency={props.currency} storeName={props.storeName} onSessionChange={handleSession} />
      </div>

      {tab === 'history' && props.history}

      <div className="caisse-sale" hidden={tab !== 'sale'}>
        <div className="caisse-catalogue">
          <div className="caisse-search-row">
            <label className="caisse-search">
              <ScanLine size={19} />
              <input
                ref={searchRef}
                value={query}
                onChange={e => { setQuery(e.target.value); setLimit(PAGE_SIZE) }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submitSearch() } }}
                placeholder="Scanner ou chercher un article"
                aria-label="Scanner ou chercher un article"
                autoComplete="off"
                enterKeyHint="search"
              />
              {query
                ? <button type="button" onClick={() => { setQuery(''); searchRef.current?.focus() }} aria-label="Effacer"><X size={16} /></button>
                : <kbd>F2</kbd>}
            </label>
            <button type="button" className={props.cameraOpen ? 'caisse-icon-button is-active' : 'caisse-icon-button'} onClick={props.onToggleCamera}
              aria-pressed={props.cameraOpen} aria-label="Scanner avec la caméra" title="Scanner avec la caméra"><Camera size={18} /></button>
            <button type="button" className={props.mobileConnected ? 'caisse-icon-button is-active' : 'caisse-icon-button'} onClick={props.onToggleMobile}
              disabled={props.mobileBusy} aria-pressed={props.mobileConnected} aria-label="Relier un téléphone" title="Relier un téléphone"><Smartphone size={18} /></button>
            <button type="button" className={filtersOpen || activeFilters ? 'caisse-icon-button is-active' : 'caisse-icon-button'} onClick={() => setFiltersOpen(open => !open)}
              aria-expanded={filtersOpen} aria-label="Filtres" title="Filtres"><SlidersHorizontal size={18} />{activeFilters > 0 && <b>{activeFilters}</b>}</button>
          </div>

          {props.scannerMessage && <p className="caisse-scan-message" role="status">{props.scannerMessage}</p>}
          <div id={props.cameraElementId} className="caisse-camera" style={{ display: props.cameraOpen ? 'block' : 'none' }} />
          {props.mobileConnected && (
            <div className="caisse-phone">
              {props.mobileQr && <img src={props.mobileQr} alt="QR de connexion du scanner mobile" />}
              <div>
                <strong>Scanner mobile connecté</strong>
                <p>Connectez le téléphone au même compte autorisé, puis scannez ce QR.</p>
                {props.mobileExpiresAt && <small><span>Expiration :</span> {new Date(props.mobileExpiresAt).toLocaleString('fr-DZ')}</small>}
                <button type="button" className="caisse-link" onClick={props.onToggleMobile}>Fermer la session</button>
              </div>
            </div>
          )}

          {usedCategories.length > 0 && (
            <div className="caisse-chips" role="group" aria-label="Catégorie">
              <button type="button" aria-pressed={!categoryId} onClick={() => changeFilter(setCategoryId, '')}>Tous</button>
              {usedCategories.map(category => (
                <button type="button" key={category.id} aria-pressed={categoryId === category.id}
                  onClick={() => changeFilter(setCategoryId, categoryId === category.id ? '' : category.id)}>{category.name}</button>
              ))}
            </div>
          )}
          {filtersOpen && (
            <div className="caisse-filters">
              <select aria-label="Marque" value={brandId} onChange={e => changeFilter(setBrandId, e.target.value)}>
                <option value="">Toutes les marques</option>
                {brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
              </select>
              <select aria-label="Taille" value={size} onChange={e => changeFilter(setSize, e.target.value)}>
                <option value="">Toutes les tailles</option>
                {sizes.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
              <select aria-label="Couleur" value={color} onChange={e => changeFilter(setColor, e.target.value)}>
                <option value="">Toutes les couleurs</option>
                {colors.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
          )}

          {groups.length > 0 ? (
            <div className="caisse-grid" aria-label="Liste des articles disponibles">
              {groups.slice(0, limit).map(group => {
                const stock = group.variants.reduce((n, v) => n + Math.max(0, stocks[v.id] ?? 0), 0)
                const minimum = group.variants.reduce((n, v) => n + Number(v.min_stock ?? 0), 0)
                const inCart = group.variants.reduce((n, v) => n + (quantityByVariant.get(v.id) ?? 0), 0)
                const prices = group.variants.map(v => Number(v.sale_price))
                const low = Math.min(...prices)
                const { product, variants: options } = group
                const label = [categories.find(c => c.id === product.category_id)?.name, brands.find(b => b.id === product.brand_id)?.name]
                  .filter(Boolean).join(' · ')
                const optionSizes = [...new Set(options.map(v => v.size?.trim()).filter((v): v is string => Boolean(v)))].sort(bySize)
                const optionColors = [...new Set(options.map(v => v.color?.trim()).filter((v): v is string => Boolean(v)))]
                return (
                  <button type="button" key={product.id} className={inCart > 0 ? 'caisse-tile is-in-cart' : 'caisse-tile'}
                    disabled={stock <= 0} onClick={() => openProduct(group)}>
                    <span className="caisse-tile-head">
                      <span className={stock <= 0 ? 'caisse-stock is-out' : stock <= Math.max(3, minimum) ? 'caisse-stock is-low' : 'caisse-stock'}>
                        {stock <= 0 ? 'Rupture' : <>{stock} <span>en stock</span></>}
                      </span>
                      {label && <small>{label}</small>}
                    </span>
                    <strong>{product.name}</strong>
                    <span className="caisse-sku" title={options.map(v => v.sku).join('\n')}>
                      <ScanBarcode size={14} aria-hidden="true" /><bdi>{options[0].sku}</bdi>
                      {options.length > 1 && <b dir="ltr">+{options.length - 1}</b>}
                    </span>
                    {(optionSizes.length > 0 || optionColors.length > 0) && (
                      <span className="caisse-options">
                        {optionSizes.slice(0, 5).map(value => <span className="caisse-size" key={value}>{value}</span>)}
                        {optionSizes.length > 5 && <span className="caisse-size" dir="ltr">+{optionSizes.length - 5}</span>}
                        {optionColors.length > 0 && (
                          <span className="caisse-colors">
                            {optionColors.slice(0, 5).map(value => {
                              const swatch = colorSwatch(value)
                              return swatch
                                ? <i key={value} style={{ background: swatch }} title={value} role="img" aria-label={value} />
                                : <span key={value}>{value}</span>
                            })}
                            {optionColors.length === 1 && colorSwatch(optionColors[0]) && <span>{optionColors[0]}</span>}
                            {optionColors.length > 5 && <span dir="ltr">+{optionColors.length - 5}</span>}
                          </span>
                        )}
                      </span>
                    )}
                    <span className="caisse-tile-foot">
                      <span className="caisse-price">{Math.max(...prices) > low && <em>dès</em>}{amount(low)} <i>{props.currency}</i></span>
                      <span className="caisse-add" key={inCart}>{inCart > 0 ? inCart : <Plus size={18} aria-hidden="true" />}</span>
                    </span>
                  </button>
                )
              })}
              {groups.length > limit && (
                <button type="button" className="caisse-more" onClick={() => setLimit(n => n + PAGE_SIZE)}>
                  <ChevronDown size={16} /><span>Afficher plus d’articles</span>
                </button>
              )}
            </div>
          ) : (
            <div className="caisse-empty">
              <Package size={28} /><p>Aucun article ne correspond.</p>
              <button type="button" className="caisse-link" onClick={resetFilters}>Effacer les filtres</button>
            </div>
          )}
        </div>

        {cartOpen && <div className="caisse-backdrop" onClick={() => setCartOpen(false)} />}
        <aside className={cartOpen ? 'caisse-cart is-open' : 'caisse-cart'} aria-label="Panier">
          <div className="caisse-cart-head">
            <h2><span>Panier</span>{itemCount > 0 && <b>{itemCount}</b>}</h2>
            {lines.length > 0 && (
              <button type="button" className={confirmClear ? 'caisse-link is-danger' : 'caisse-link'} disabled={busy}
                onBlur={() => setConfirmClear(false)}
                onClick={() => {
                  if (confirmClear) onCartChange(() => [])
                  setConfirmClear(!confirmClear)
                }}>{confirmClear ? 'Confirmer ?' : 'Vider'}</button>
            )}
            <button type="button" className="caisse-icon-button caisse-cart-close" onClick={() => setCartOpen(false)} aria-label="Fermer le panier"><X size={18} /></button>
          </div>

          {lines.length === 0 ? (
            receipt ? (
              <div className="caisse-done" role="status">
                <span className="caisse-done-icon"><Check size={28} /></span>
                <strong>Vente enregistrée</strong>
                <p>{receipt.sale_number === null
                  ? 'Elle sera envoyée automatiquement au retour de la connexion.'
                  : <><span>Facture</span> #{receipt.sale_number} · {amount(receipt.total)} {props.currency}</>}</p>
                {receipt.change > 0 && (
                  <div className="caisse-done-change"><span>Monnaie à rendre</span><strong>{amount(receipt.change)} {props.currency}</strong></div>
                )}
                {receipt.sale_number !== null && (
                  <button type="button" className="caisse-secondary" disabled={props.receiptLoading} onClick={props.onPrintReceipt}>
                    <Printer size={17} /><span>Imprimer le reçu</span>
                  </button>
                )}
                <button type="button" className="caisse-pay" onClick={() => { props.onDismissReceipt(); setCartOpen(false); searchRef.current?.focus({ preventScroll: true }) }}>
                  <span>Nouvelle vente</span>
                </button>
              </div>
            ) : (
              <div className="caisse-empty"><ShoppingBag size={28} /><p>Scannez ou touchez un article pour commencer.</p></div>
            )
          ) : (
            <>
              <ul className="caisse-lines">
                {lines.map(line => (
                  <li key={line.variant_id}>
                    <div className="caisse-line-main">
                      <div>
                        <strong>{line.name}</strong>
                        <small>{[line.size, line.color].filter(Boolean).join(' · ') || line.sku}</small>
                      </div>
                      <div className="caisse-line-total">
                        {line.lineDiscount > 0 && <s>{amount(line.unit_price * line.quantity)}</s>}
                        <strong>{amount(line.lineTotal)}</strong>
                      </div>
                    </div>
                    <div className="caisse-line-tools">
                      <div className="caisse-stepper">
                        <button type="button" onClick={() => setQuantity(line.variant_id, -1)} aria-label={line.quantity > 1 ? 'Diminuer la quantité' : 'Retirer l’article'}>
                          {line.quantity > 1 ? <Minus size={16} /> : <Trash2 size={16} />}
                        </button>
                        <b>{line.quantity}</b>
                        <button type="button" disabled={line.quantity >= line.stock} onClick={() => setQuantity(line.variant_id, 1)} aria-label="Augmenter la quantité"><Plus size={16} /></button>
                      </div>
                      {line.promotionName ? (
                        <span className="caisse-promo"><Tag size={13} />{line.promotionName}</span>
                      ) : (
                        <button type="button" className="caisse-link" aria-expanded={discountFor === line.variant_id}
                          onClick={() => setDiscountFor(id => id === line.variant_id ? null : line.variant_id)}>
                          <Tag size={14} /><span>Remise</span>
                          {line.discount_value > 0 && <b>−{amount(line.discount_value)}{line.discount_type === 'percent' ? ' %' : ''}</b>}
                        </button>
                      )}
                    </div>
                    {discountFor === line.variant_id && !line.promotionName && (
                      <div className="caisse-discount">
                        <input type="number" min="0" step="0.01" inputMode="decimal" autoFocus aria-label="Remise par pièce" placeholder="0"
                          value={line.discount_value || ''} onChange={e => setDiscount(line.variant_id, line.discount_type, e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') setDiscountFor(null) }} />
                        <div className="caisse-segments" role="group" aria-label="Type de réduction">
                          <button type="button" aria-pressed={line.discount_type === 'amount'} onClick={() => setDiscount(line.variant_id, 'amount', String(line.discount_value))}>{props.currency}</button>
                          <button type="button" aria-pressed={line.discount_type === 'percent'} onClick={() => setDiscount(line.variant_id, 'percent', String(line.discount_value))}>%</button>
                        </div>
                        <small>par pièce</small>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              <div className="caisse-checkout">
                {customerOpen ? (
                  <div className="caisse-customer-picker">
                    <div className="caisse-customer-search">
                      <input autoFocus value={customerQuery} onChange={e => setCustomerQuery(e.target.value)} placeholder="Nom ou téléphone" aria-label="Chercher un client" />
                      <button type="button" className="caisse-icon-button" onClick={() => setCustomerOpen(false)} aria-label="Fermer"><X size={16} /></button>
                    </div>
                    <button type="button" onClick={() => { props.onCustomerChange(''); setCustomerOpen(false) }}>Client de passage</button>
                    {customerMatches.map(c => (
                      <button type="button" key={c.id} onClick={() => { props.onCustomerChange(c.id); setCustomerOpen(false) }}>
                        <span>{c.full_name}</span>{c.phone && <small dir="ltr">{c.phone}</small>}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button type="button" className="caisse-customer" onClick={() => { setCustomerQuery(''); setCustomerOpen(true) }}>
                    <UserRound size={16} /><span>{customer?.full_name ?? 'Client de passage'}</span><em>Changer</em>
                  </button>
                )}

                {customer && props.points.value > 0 && (
                  <label className="caisse-points">
                    <input type="checkbox" checked={props.points.used > 0} disabled={!props.points.usable} onChange={e => props.onUsePoints(e.target.checked)} />
                    <span>{props.points.usable ? 'Utiliser les points' : 'Points de fidélité'}</span>
                    <strong>{props.points.usable ? `${amount(props.points.usable)} pts = ${amount(props.points.usable * props.points.value)} ${props.currency}` : `${amount(props.points.balance)} pts`}</strong>
                  </label>
                )}

                <div className="caisse-segments caisse-methods" role="group" aria-label="Moyen de paiement">
                  {ALL_METHODS.map(({ id, label, icon: Icon }) => (
                    <button type="button" key={id} aria-pressed={paymentMethod === id} onClick={() => props.onPaymentMethodChange(id)}>
                      <Icon size={17} /><span>{label}</span>
                    </button>
                  ))}
                </div>

                {paymentMethod !== 'card' && (
                  <div className="caisse-cash">
                    <label>
                      <span>{paymentMethod === 'cash' ? 'Montant reçu' : paymentMethod === 'credit' ? 'Acompte en espèces' : 'Part en espèces'}</span>
                      <input type="number" min="0" step="0.01" inputMode="decimal" value={props.cashReceived}
                        onChange={e => props.onCashReceivedChange(e.target.value)}
                        placeholder={paymentMethod === 'cash' ? amount(total) : '0'} />
                    </label>
                    {paymentMethod === 'cash' && (
                      <div className="caisse-quick">
                        <button type="button" aria-pressed={!props.cashReceived} onClick={() => props.onCashReceivedChange('')}>Exact</button>
                        {suggestedCash(total).map(value => (
                          <button type="button" key={value} aria-pressed={Number(props.cashReceived) === value} onClick={() => props.onCashReceivedChange(String(value))}>{amount(value)}</button>
                        ))}
                      </div>
                    )}
                    {paymentMethod === 'credit' && <>
                      <label><span>À payer avant le</span><input type="date" value={props.dueDate} onChange={e => props.onDueDateChange(e.target.value)} /></label>
                      {customer
                        ? <p className="caisse-result"><span>Reste à crédit</span><strong>{amount(props.cardValue)} {props.currency}</strong></p>
                        : <button type="button" className="caisse-result is-missing caisse-pick" onClick={() => { setCustomerQuery(''); setCustomerOpen(true) }}>Choisissez un client enregistré</button>}
                    </>}
                    {paymentMethod === 'mixed' && <p className="caisse-result"><span>Reste par carte</span><strong>{amount(props.cardValue)} {props.currency}</strong></p>}
                  </div>
                )}

                <div className="caisse-foot">
                  {paymentMethod === 'cash' && props.remainingValue > 0 && <p className="caisse-result is-missing"><span>Il manque</span><strong>{amount(props.remainingValue)} {props.currency}</strong></p>}
                  {paymentMethod === 'cash' && props.changeValue > 0 && <p className="caisse-result is-change"><span>Monnaie à rendre</span><strong>{amount(props.changeValue)} {props.currency}</strong></p>}
                  <div className="caisse-totals">
                    {props.discountTotal > 0 && <>
                      <p><span>Sous-total</span><span>{amount(props.subtotal)} {props.currency}</span></p>
                      <p><span>Remises</span><span>−{amount(props.discountTotal)} {props.currency}</span></p>
                    </>}
                    {props.points.used > 0 && <p><span>Points de fidélité</span><span>−{amount(props.points.amount)} {props.currency}</span></p>}
                    <p className="caisse-total"><span>Total</span><strong>{amount(total)} <i>{props.currency}</i></strong></p>
                  </div>
  
                  {sessionClosed ? (
                    <button type="button" className="caisse-pay is-locked" onClick={() => { setTab('session'); setCartOpen(false) }}>
                      <Lock size={18} /><span>Ouvrir la caisse pour encaisser</span>
                    </button>
                  ) : (
                    <button type="button" className="caisse-pay" disabled={!canCheckout} onClick={onCheckout}>
                      <span>{busy ? 'Validation…' : paymentMethod === 'credit' ? 'Vendre à crédit' : 'Encaisser'}</span>{!busy && <kbd>F9</kbd>}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </aside>

        {(lines.length > 0 || receipt) && !cartOpen && (
          <button type="button" className="caisse-cart-bar" onClick={() => setCartOpen(true)}>
            {lines.length > 0
              ? <><b>{itemCount}</b><span>Voir le panier</span><strong>{amount(total)} {props.currency}</strong></>
              : <><Check size={18} /><span>Vente enregistrée</span></>}
          </button>
        )}
      </div>

      {pickerProduct && tab === 'sale' && (
        <div className="caisse-modal" onClick={() => setPickerId(null)}>
          <div role="dialog" aria-modal="true" aria-label={pickerProduct.name} onClick={e => e.stopPropagation()}>
            <header>
              <div><h3>{pickerProduct.name}</h3><p>Choisissez la taille et la couleur</p></div>
              <button type="button" className="caisse-icon-button" onClick={() => setPickerId(null)} aria-label="Fermer"><X size={18} /></button>
            </header>
            <div className="caisse-variants">
              {pickerVariants.map(variant => {
                const inCart = quantityByVariant.get(variant.id) ?? 0
                const left = Math.max(0, (stocks[variant.id] ?? 0) - inCart)
                return (
                  <button type="button" key={variant.id} disabled={left <= 0} onClick={() => { onAdd(variant.id); setQuery(''); setPickerId(null) }}>
                    {inCart > 0 && <b className="caisse-tile-count">{inCart}</b>}
                    <strong>{variant.size || variant.color || variant.sku}</strong>
                    {variant.size && variant.color && <span>{variant.color}</span>}
                    <span className="caisse-sku"><bdi>{variant.sku}</bdi></span>
                    <span className="caisse-price">{amount(Number(variant.sale_price))} <i>{props.currency}</i></span>
                    <span className={left <= 0 ? 'caisse-stock is-out' : left <= Number(variant.min_stock ?? 0) ? 'caisse-stock is-low' : 'caisse-stock'}>
                      {left <= 0 ? 'Rupture' : <>{left} <span>en stock</span></>}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
