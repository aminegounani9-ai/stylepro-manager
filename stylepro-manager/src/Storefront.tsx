import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, ShoppingBag, Search, X, Plus, Minus, Store, ShieldCheck, Truck } from 'lucide-react'
import { supabase } from './lib/supabase'
import './storefront.css'

type Variant = { id: string; sku: string; size: string | null; color: string | null; sale_price: number; available: number }
type Product = { id: string; name: string; description: string | null; target_audience: string; image_url: string | null; category: string | null; brand: string | null; variants: Variant[] }
type StorefrontData = { store: { id: string; name: string; currency: string }; products: Product[] }
type CartLine = { variant: Variant; product: Product; quantity: number }
type ShippingRate = { wilaya_code: string; wilaya_name: string; delivery_price: number }

export default function Storefront() {
  const storeId = window.location.pathname.split('/').filter(Boolean)[1] || ''
  const [data, setData] = useState<StorefrontData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Tout')
  const [cart, setCart] = useState<CartLine[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([])
  const [selectedWilaya, setSelectedWilaya] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let alive = true
    const loadStorefront = async () => {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storeId)) {
        setError('Lien boutique invalide.')
        setLoading(false)
        return
      }
      try {
        const { data: result, error: rpcError } = await supabase.rpc('get_public_storefront', { p_store_id: storeId })
        if (!alive) return
        if (rpcError) throw rpcError
        if (!result?.store) throw new Error('Cette boutique est introuvable ou indisponible.')
        setData(result as StorefrontData)
        const { data: rates, error: ratesError } = await supabase
          .from('store_shipping_rates')
          .select('wilaya_code,wilaya_name,delivery_price')
          .eq('store_id', storeId)
          .eq('is_active', true)
          .order('wilaya_code')
        if (ratesError) throw ratesError
        setShippingRates((rates ?? []) as ShippingRate[])
      } catch (reason: unknown) {
        if (alive) setError(reason instanceof Error ? reason.message : 'Impossible de charger la boutique.')
      } finally {
        if (alive) setLoading(false)
      }
    }
    void loadStorefront()
    return () => { alive = false }
  }, [storeId])

  const categories = useMemo(() => ['Tout', ...Array.from(new Set((data?.products ?? []).map(p => p.category).filter((v): v is string => Boolean(v))))], [data])
  const products = useMemo(() => (data?.products ?? []).filter(p =>
    (category === 'Tout' || p.category === category) &&
    (p.name.toLowerCase().includes(search.toLowerCase()) || (p.brand ?? '').toLowerCase().includes(search.toLowerCase()))
  ), [data, category, search])
  const total = cart.reduce((sum, line) => sum + Number(line.variant.sale_price) * line.quantity, 0)
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0)
  const selectedRate = shippingRates.find(rate => rate.wilaya_code === selectedWilaya)
  const shippingPrice = Number(selectedRate?.delivery_price ?? 0)
  const orderTotal = total + shippingPrice

  function add(product: Product, variant: Variant) {
    setCart(current => {
      const existing = current.find(line => line.variant.id === variant.id)
      if (existing) return current.map(line => line.variant.id === variant.id ? { ...line, quantity: Math.min(variant.available, line.quantity + 1) } : line)
      return [...current, { product, variant, quantity: 1 }]
    })
    setNotice('Article ajouté au panier')
    window.setTimeout(() => setNotice(''), 1800)
  }
  function changeQty(id: string, delta: number) {
    setCart(current => current.map(line => line.variant.id === id ? { ...line, quantity: Math.max(0, Math.min(line.variant.available, line.quantity + delta)) } : line).filter(line => line.quantity > 0))
  }
  async function shareOrder() {
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim() || !selectedRate || cart.length === 0) {
      setNotice('Renseignez votre nom, téléphone, adresse et panier.')
      return
    }
    setNotice('Envoi de la commande…')
    const { data: result, error: submitError } = await supabase.rpc('submit_web_order', {
      p_store_id: storeId,
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_customer_note: `Livraison: ${selectedRate.wilaya_code} - ${selectedRate.wilaya_name} | Tarif: ${shippingPrice} ${data?.store.currency || 'DZD'}`,
      p_delivery_address: deliveryAddress.trim(),
      p_items: cart.map(line => ({ variant_id: line.variant.id, quantity: line.quantity })),
    })
    if (submitError) {
      setNotice(submitError.message || 'Impossible d’envoyer la commande.')
      return
    }
    setCart([])
    setCartOpen(false)
    setCustomerName('')
    setCustomerPhone('')
    setDeliveryAddress('')
    setSelectedWilaya('')
    setNotice(`Commande #${result.order_number} envoyée avec succès !`)
  }

  if (loading) return <main className="shop-state"><div className="shop-spinner" /><p>Préparation de la boutique…</p></main>
  if (error || !data) return <main className="shop-state"><Store size={34}/><h1>Boutique indisponible</h1><p>{error || 'Aucun contenu disponible.'}</p></main>

  return <div className="storefront">
    <div className="shop-announcement">NOUVELLE COLLECTION · Découvrez nos articles disponibles</div>
    <header className="shop-header">
      <a className="shop-brand" href="#"><span className="shop-brand-mark"><Store size={20}/></span><span>{data.store.name}<small>COLLECTION & STYLE</small></span></a>
      <nav><a href="#catalogue">Catalogue</a><a href="#about">Notre boutique</a></nav>
      <button className="shop-cart-button" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/> Panier <b>{itemCount}</b></button>
    </header>
    <section className="shop-hero">
      <div className="shop-hero-copy"><span className="shop-eyebrow">STYLE • QUALITÉ • ÉLÉGANCE</span><h1>Trouvez votre<br/><em>style unique.</em></h1><p>Explorez notre sélection et choisissez vos tailles et couleurs préférées. Votre prochain coup de cœur vous attend.</p><a href="#catalogue" className="shop-primary">Explorer la collection <ArrowRight size={17}/></a><div className="shop-trust"><span><ShieldCheck size={16}/> Articles sélectionnés</span><span><Truck size={16}/> Contact direct boutique</span></div></div>
      <div className="shop-hero-art"><div className="shop-art-orbit"/><div className="shop-art-card"><ShoppingBag size={62}/><span>YOUR STYLE<br/>YOUR STORY</span></div><span className="shop-art-note">NEW<br/>SEASON</span></div>
    </section>
    <main id="catalogue" className="shop-catalogue">
      <div className="shop-section-heading"><div><span className="shop-eyebrow">LA SÉLECTION</span><h2>Nos articles</h2><p>Des pièces disponibles, prêtes à être commandées.</p></div><label className="shop-search"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher un article…"/></label></div>
      <div className="shop-categories">{categories.map(item => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
      {products.length ? <div className="shop-grid">{products.map(product => <article className="shop-product" key={product.id}><div className="shop-product-image">{product.image_url ? <img src={product.image_url} alt={product.name} loading="lazy"/> : <div className="shop-no-image"><ShoppingBag size={34}/><span>{product.name}</span></div>}<span className="shop-stock-pill">Disponible</span></div><div className="shop-product-info"><div className="shop-product-overline">{product.brand || product.category || 'COLLECTION'}</div><h3>{product.name}</h3>{product.description && <p>{product.description}</p>}<div className="shop-variant-list">{product.variants.map(variant => <div className="shop-variant" key={variant.id}><div><b>{variant.size || 'Standard'}</b><span>{variant.color || 'Couleur standard'} · {variant.available} dispo.</span></div><strong>{Number(variant.sale_price).toLocaleString('fr-DZ')} {data.store.currency}</strong><button aria-label={`Ajouter ${product.name}`} onClick={() => add(product, variant)}><Plus size={17}/></button></div>)}</div></div></article>)}</div> : <div className="shop-empty">Aucun article disponible pour cette recherche.</div>}
    </main>
    <section id="about" className="shop-about"><div><span className="shop-eyebrow">VOTRE BOUTIQUE EN LIGNE</span><h2>Un choix simple.<br/><em>Un style qui vous ressemble.</em></h2></div><p>Choisissez vos articles, tailles et couleurs, puis envoyez votre demande à la boutique. La disponibilité finale et les modalités de livraison seront confirmées directement par notre équipe.</p></section>
    <footer className="shop-footer"><a className="shop-brand" href="#"><span className="shop-brand-mark"><Store size={18}/></span><span>{data.store.name}<small>MERCI POUR VOTRE VISITE</small></span></a><span>© {new Date().getFullYear()} {data.store.name}. Tous droits réservés.</span><span>Powered by StylePro Manager</span></footer>
    {notice && <div className="shop-toast">{notice}</div>}
    {cartOpen && <div className="shop-drawer-backdrop" onClick={() => setCartOpen(false)}><aside className="shop-drawer" onClick={e => e.stopPropagation()}><div className="shop-drawer-head"><div><span className="shop-eyebrow">VOTRE SÉLECTION</span><h2>Mon panier ({itemCount})</h2></div><button onClick={() => setCartOpen(false)}><X/></button></div>{cart.length ? <><div className="shop-cart-lines">{cart.map(line => <div className="shop-cart-line" key={line.variant.id}><div><b>{line.product.name}</b><span>{line.variant.size || 'Standard'} · {line.variant.color || '—'}</span><strong>{(Number(line.variant.sale_price) * line.quantity).toLocaleString('fr-DZ')} {data.store.currency}</strong></div><div className="shop-qty"><button onClick={() => changeQty(line.variant.id, -1)}><Minus size={14}/></button><b>{line.quantity}</b><button onClick={() => changeQty(line.variant.id, 1)}><Plus size={14}/></button></div></div>)}</div><div className="shop-checkout"><label>Votre nom<input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Nom et prénom"/></label><label>Téléphone<input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="05 / 06 / 07…" inputMode="tel" autoComplete="tel"/></label><label>Wilaya de livraison<select value={selectedWilaya} onChange={e => setSelectedWilaya(e.target.value)} required><option value="">Choisir une wilaya</option>{shippingRates.map(rate => <option key={rate.wilaya_code} value={rate.wilaya_code}>{rate.wilaya_code} - {rate.wilaya_name}</option>)}</select></label>{selectedRate && <div className="shop-shipping-price"><span><Truck size={15}/> Livraison vers {selectedRate.wilaya_name}</span><strong>{shippingPrice.toLocaleString('fr-DZ')} {data.store.currency}</strong></div>}<label>Adresse de livraison<input value={deliveryAddress} onChange={e => setDeliveryAddress(e.target.value)} placeholder="Adresse complète, commune…" autoComplete="street-address" maxLength={500}/></label><div className="shop-total"><span>Total avec livraison</span><strong>{orderTotal.toLocaleString('fr-DZ')} {data.store.currency}</strong></div><button className="shop-primary shop-submit" onClick={() => void shareOrder()}>Envoyer ma demande <ArrowRight size={17}/></button><small>Votre demande sera enregistrée dans la boutique. La disponibilité et la livraison seront confirmées par l'équipe.</small></div></> : <div className="shop-empty">Votre panier est vide.</div>}</aside></div>}
  </div>
}
