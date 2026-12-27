import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ShoppingBag, Search, X, Plus, Minus, Store, MessageCircle, Phone, MapPin, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react'
import { supabase } from './lib/supabase'
import StorefrontProductCard from './StorefrontProductCard'
import { DEFAULT_STOREFRONT_THEME, findStorefrontTheme, loadThemeFonts } from './storefrontThemes'
import type { ShopLanguage } from './storefrontThemes'
import './storefront.css'
import './storefront-themes.css'

export type Variant = { id: string; sku: string; size: string | null; color: string | null; sale_price: number; available: number }
export type Product = { id: string; name: string; description: string | null; target_audience: string; image_url: string | null; images?: string[]; category: string | null; brand: string | null; variants: Variant[] }
type StorefrontData = { store: { id: string; name: string; currency: string }; products: Product[] }
type ShopIdentity = { logo_url?: string | null; phone?: string | null; address?: string | null; whatsapp?: string | null; landing_theme?: string | null }
type CartLine = { variant: Variant; product: Product; quantity: number }
type ShippingRate = { wilaya_code: string; wilaya_name: string; delivery_price: number }
type SortMode = 'recent' | 'price-asc' | 'price-desc'

const SHOP_AR: Record<string, string> = {
  'Articles':'المنتجات','Comment commander':'كيف تطلب','Contact':'اتصل بنا','Panier':'السلة','Mon panier':'سلتي','Fermer':'إغلاق',
  'Voir les articles':'شاهد المنتجات','Écrire sur WhatsApp':'راسلنا على واتساب','Nos articles':'منتجاتنا',
  'Rechercher un article':'ابحث عن منتج','Rechercher':'بحث','Trier':'ترتيب','Nouveautés':'الأحدث','Prix croissant':'السعر: من الأقل','Prix décroissant':'السعر: من الأعلى',
  'Tout':'الكل','Rupture de stock':'نفد من المخزون','Indisponible':'غير متوفر','Standard':'قياسي','Couleur standard':'لون قياسي',
  'Taille':'المقاس','Couleur':'اللون','Ajouter au panier':'أضف إلى السلة','Agrandir la photo':'تكبير الصورة',
  'Photo précédente':'الصورة السابقة','Photo suivante':'الصورة التالية','Photo':'الصورة','Photos du produit':'صور المنتج',
  'Aucun article ne correspond à cette recherche.':'لا توجد منتجات مطابقة لهذا البحث.','Afficher tous les articles':'عرض كل المنتجات',
  'Aucun article en ligne pour le moment.':'لا توجد منتجات معروضة حالياً.',
  'La boutique au quotidien':'المتجر في يومياتكم','Parcourez la boutique et trouvez vos pièces préférées.':'تصفحوا المتجر واكتشفوا القطع التي تناسبكم.',
  'Choisissez':'اختر','Sélectionnez vos articles, votre taille et votre couleur.':'حدد المنتجات والمقاس واللون.',
  'Commandez':'اطلب','Indiquez votre nom, votre téléphone et votre adresse de livraison.':'أدخل اسمك وهاتفك وعنوان التوصيل.',
  'Recevez':'استلم','La boutique confirme la disponibilité avec vous, puis organise la livraison.':'يؤكد المتجر التوفر معك ثم ينظم التوصيل.',
  'Tous droits réservés.':'جميع الحقوق محفوظة.','Boutique créée avec StylePro Manager':'متجر منشأ بواسطة StylePro Manager',
  'Votre nom':'اسمك','Nom et prénom':'الاسم واللقب','Téléphone':'الهاتف','Wilaya de livraison':'ولاية التوصيل',
  'Choisir une wilaya':'اختر الولاية','Adresse de livraison':'عنوان التوصيل','Adresse complète, commune':'العنوان الكامل، البلدية',
  'Livraison vers':'التوصيل إلى','Sous-total':'المجموع الفرعي','Total avec livraison':'الإجمالي مع التوصيل','Envoyer ma commande':'إرسال طلبي',
  'La boutique confirmera la disponibilité et la livraison avec vous.':'سيؤكد المتجر معك التوفر والتوصيل.',
  'Votre panier est vide.':'سلتك فارغة.','Article ajouté au panier':'تمت إضافة المنتج إلى السلة',
  'Renseignez votre nom, votre téléphone, votre wilaya et votre adresse.':'يرجى إدخال الاسم والهاتف والولاية والعنوان.',
  'La livraison en ligne n’est pas encore configurée. Contactez la boutique pour commander.':'التوصيل عبر الإنترنت غير مهيأ بعد. اتصل بالمتجر للطلب.',
  'Envoi de la commande…':'جارٍ إرسال الطلب…','Impossible d’envoyer la commande.':'تعذر إرسال الطلب.',
  'Commande envoyée':'تم إرسال الطلب','Continuer mes achats':'مواصلة التسوق','Numéro de commande':'رقم الطلب',
  'Diminuer la quantité':'إنقاص الكمية','Augmenter la quantité':'زيادة الكمية',
  'Lien boutique invalide.':'رابط المتجر غير صالح.','Cette boutique est introuvable ou indisponible.':'هذا المتجر غير موجود أو غير متاح.',
  'Impossible de charger la boutique.':'تعذر تحميل المتجر.','Préparation de la boutique…':'جارٍ تحضير المتجر…',
  'Boutique indisponible':'المتجر غير متاح','Aucun contenu disponible.':'لا يوجد محتوى متاح.',
}

const translate = (language: ShopLanguage, value: string) => language === 'ar' ? (SHOP_AR[value] || value) : value
const lowestPrice = (product: Product) => Math.min(...product.variants.map(variant => Number(variant.sale_price)))

async function listProductImages(storeId: string, product: Product): Promise<Product> {
  const bucket = supabase.storage.from('product-images')
  const { data: files } = await bucket.list(`${storeId}/${product.id}`, { limit: 30, sortBy: { column: 'name', order: 'asc' } })
  const stored = (files ?? []).filter(file => file.name && !file.name.startsWith('.')).map(file => bucket.getPublicUrl(`${storeId}/${product.id}/${file.name}`).data.publicUrl)
  return { ...product, images: [...new Set([...(product.image_url ? [product.image_url] : []), ...stored])] }
}

export default function Storefront() {
  const storeId = window.location.pathname.split('/').filter(Boolean)[1] || ''
  // ?theme=… lets the store owner look at a theme before saving it.
  const previewTheme = findStorefrontTheme(new URLSearchParams(window.location.search).get('theme'))
  const [language, setLanguage] = useState<ShopLanguage>(() => localStorage.getItem('stylepro-language') === 'ar' ? 'ar' : 'fr')
  const t = (value: string) => translate(language, value)
  useEffect(() => {
    localStorage.setItem('stylepro-language', language)
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.dataset.language = language
  }, [language])
  const [data, setData] = useState<StorefrontData | null>(null)
  const [identity, setIdentity] = useState<ShopIdentity | null>(null)
  const [landingPhotos, setLandingPhotos] = useState<Record<string, string>>({})
  const [cartPulse, setCartPulse] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Tout')
  const [sort, setSort] = useState<SortMode>('recent')
  const [cart, setCart] = useState<CartLine[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([])
  const [selectedWilaya, setSelectedWilaya] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [orderNumber, setOrderNumber] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [lightbox, setLightbox] = useState<{ productId: string; index: number } | null>(null)

  useEffect(() => {
    if (!lightbox && !cartOpen) return
    const count = data?.products.find(product => product.id === lightbox?.productId)?.images?.length || 1
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { if (lightbox) setLightbox(null); else setCartOpen(false) }
      const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
      if (delta) setLightbox(current => current ? { ...current, index: (current.index + delta + count) % count } : null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightbox, cartOpen, data])

  useEffect(() => {
    let alive = true
    const loadStorefront = async () => {
      try {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storeId)) throw new Error('Lien boutique invalide.')
        const logos = supabase.storage.from('store-logos')
        // The theme comes with the identity, so wait for both before the first paint.
        const [{ data: result, error: rpcError }, { data: identityResult }, { data: landingFiles }, { data: rates }] = await Promise.all([
          supabase.rpc('get_public_storefront', { p_store_id: storeId }),
          supabase.rpc('get_public_store_identity', { p_store_id: storeId }),
          logos.list(`${storeId}/landing`, { limit: 8, sortBy: { column: 'name', order: 'asc' } }),
          supabase.from('store_shipping_rates').select('wilaya_code,wilaya_name,delivery_price').eq('store_id', storeId).eq('is_active', true).order('wilaya_code'),
        ])
        if (!alive) return
        if (rpcError) throw rpcError
        if (!result?.store) throw new Error('Cette boutique est introuvable ou indisponible.')
        const products = ((result.products ?? []) as Product[]).map(product => ({ ...product, images: product.image_url ? [product.image_url] : [] }))
        setData({ ...(result as StorefrontData), products })
        if (identityResult && typeof identityResult === 'object') setIdentity(identityResult as ShopIdentity)
        setLandingPhotos(Object.fromEntries((landingFiles ?? []).filter(file => file.name && !file.name.startsWith('.')).map(file => [file.name.replace(/\.[^.]+$/, ''), `${logos.getPublicUrl(`${storeId}/landing/${file.name}`).data.publicUrl}?v=${encodeURIComponent(file.updated_at || file.created_at || '')}`])))
        setShippingRates((rates ?? []) as ShippingRate[])
        setLoading(false)
        // Extra gallery photos arrive after the page is already usable.
        const withGalleries = await Promise.all(products.map(product => listProductImages(storeId, product)))
        if (alive) setData({ ...(result as StorefrontData), products: withGalleries })
      } catch (reason: unknown) {
        if (!alive) return
        setError(reason instanceof Error ? reason.message : 'Impossible de charger la boutique.')
        setLoading(false)
      }
    }
    void loadStorefront()
    return () => { alive = false }
  }, [storeId])

  const theme = previewTheme ?? findStorefrontTheme(identity?.landing_theme) ?? DEFAULT_STOREFRONT_THEME
  useEffect(() => { if (!loading) loadThemeFonts([theme]) }, [loading, theme])
  const storeName = data?.store.name
  useEffect(() => { if (storeName) document.title = storeName }, [storeName])

  const categories = useMemo(() => ['Tout', ...new Set((data?.products ?? []).map(p => p.category).filter((v): v is string => Boolean(v)))], [data])
  const products = useMemo(() => {
    const query = search.trim().toLowerCase()
    const found = (data?.products ?? []).filter(p =>
      (category === 'Tout' || p.category === category) &&
      (p.name.toLowerCase().includes(query) || (p.brand ?? '').toLowerCase().includes(query)))
    if (sort === 'recent') return found
    return [...found].sort((a, b) => (lowestPrice(a) - lowestPrice(b)) * (sort === 'price-asc' ? 1 : -1))
  }, [data, category, search, sort])
  const total = cart.reduce((sum, line) => sum + Number(line.variant.sale_price) * line.quantity, 0)
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0)
  const selectedRate = shippingRates.find(rate => rate.wilaya_code === selectedWilaya)
  const shippingPrice = Number(selectedRate?.delivery_price ?? 0)
  const whatsappNumber = (identity?.whatsapp || identity?.phone || '').replace(/\D/g, '')
  const whatsappHref = whatsappNumber ? `https://wa.me/${whatsappNumber}` : ''

  function add(product: Product, variant: Variant) {
    if (variant.available <= 0) return
    setCart(current => {
      const existing = current.find(line => line.variant.id === variant.id)
      if (existing) return current.map(line => line.variant.id === variant.id ? { ...line, quantity: Math.min(variant.available, line.quantity + 1) } : line)
      return [...current, { product, variant, quantity: 1 }]
    })
    setOrderNumber(null)
    setCartPulse(true)
    window.setTimeout(() => setCartPulse(false), 850)
    setNotice(t('Article ajouté au panier'))
    window.setTimeout(() => setNotice(''), 1800)
  }
  function changeQty(id: string, delta: number) {
    setCart(current => current.map(line => line.variant.id === id ? { ...line, quantity: Math.max(0, Math.min(line.variant.available, line.quantity + delta)) } : line).filter(line => line.quantity > 0))
  }
  function closeCart() {
    setCartOpen(false)
    setOrderNumber(null)
    setOrderError('')
  }
  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim() || !selectedRate || cart.length === 0) {
      setOrderError(t('Renseignez votre nom, votre téléphone, votre wilaya et votre adresse.'))
      return
    }
    setSubmitting(true)
    setOrderError('')
    try {
      const { data: result, error: submitError } = await supabase.rpc('submit_web_order', {
        p_store_id: storeId,
        p_customer_name: customerName.trim(),
        p_customer_phone: customerPhone.trim(),
        p_customer_note: `Livraison: ${selectedRate.wilaya_code} - ${selectedRate.wilaya_name} | Tarif: ${shippingPrice} ${data?.store.currency || 'DZD'}`,
        p_delivery_address: deliveryAddress.trim(),
        p_items: cart.map(line => ({ variant_id: line.variant.id, quantity: line.quantity })),
      })
      if (submitError) throw submitError
      setCart([])
      setCustomerName('')
      setCustomerPhone('')
      setDeliveryAddress('')
      setSelectedWilaya('')
      setOrderNumber(String(result.order_number))
    } catch (reason: unknown) {
      const message = (reason as { message?: string } | null)?.message
      setOrderError(message || t('Impossible d’envoyer la commande.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <div className="storefront sf-state" data-shop-theme={previewTheme?.id}><div className="sf-spinner" /><p>{t('Préparation de la boutique…')}</p></div>
  if (error || !data) return <div className="storefront sf-state"><Store size={34} /><h1>{t('Boutique indisponible')}</h1><p>{t(error || 'Aucun contenu disponible.')}</p></div>

  const { store } = data
  const money = (value: number) => `${value.toLocaleString('fr-DZ')} ${store.currency}`
  const copy = theme.copy[language]
  const productPhotos = data.products.map(product => product.image_url || product.images?.[0]).filter((src): src is string => Boolean(src))
  const heroPhotos = [...new Set([...(landingPhotos.hero ? [landingPhotos.hero] : []), ...productPhotos])].slice(0, 3)
  const brand = <a className="sf-brand" href="#top">
    {identity?.logo_url ? <img src={identity.logo_url} alt="" /> : <span className="sf-brand-mark"><Store size={19} /></span>}
    <span>{store.name}</span>
  </a>
  const lightboxProduct = lightbox ? data.products.find(product => product.id === lightbox.productId) : undefined
  const lightboxImages = lightboxProduct?.images ?? []

  return <div className="storefront" id="top" data-shop-theme={theme.id}>
    {previewTheme
      ? <p className="sf-announcement">{language === 'ar' ? `معاينة قالب ${theme.name}. لا يراه زبائنك.` : `Aperçu du thème ${theme.name}. Vos clients ne le voient pas.`}</p>
      : shippingRates.length > 0 && <p className="sf-announcement">{language === 'ar' ? `التوصيل متوفر إلى ${shippingRates.length} ولاية` : `Livraison disponible vers ${shippingRates.length} wilaya${shippingRates.length > 1 ? 's' : ''}`}</p>}
    <header className="sf-header">
      {brand}
      <nav><a href="#catalogue">{t('Articles')}</a><a href="#commander">{t('Comment commander')}</a><a href="#contact">{t('Contact')}</a></nav>
      <div className="sf-header-actions">
        <button type="button" className="sf-header-button" lang={language === 'fr' ? 'ar' : 'fr'} onClick={() => setLanguage(language === 'fr' ? 'ar' : 'fr')}>{language === 'fr' ? 'عربي' : 'Français'}</button>
        <button type="button" className={`sf-header-button sf-cart-button${cartPulse ? ' is-pulsing' : ''}`} onClick={() => setCartOpen(true)}><ShoppingBag size={18} /><span>{t('Panier')}</span><b>{itemCount}</b></button>
      </div>
    </header>

    <section className={`sf-hero sf-hero-${theme.hero} has-${heroPhotos.length}-photos`}>
      <div className="sf-hero-copy">
        <h1>{copy.title ?? store.name}</h1>
        <p>{copy.text}</p>
        <div className="sf-hero-actions">
          <a href="#catalogue" className="sf-button">{t('Voir les articles')}</a>
          {whatsappHref && <a className="sf-button is-quiet" href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle size={18} />{t('Écrire sur WhatsApp')}</a>}
        </div>
      </div>
      {theme.hero !== 'compact' && heroPhotos.length > 0 && <div className="sf-hero-photos">{heroPhotos.map(src => <img key={src} src={src} alt="" />)}</div>}
    </section>

    <section id="catalogue" className="sf-section sf-catalogue">
      <div className="sf-catalogue-head">
        <h2>{t('Nos articles')}</h2>
        <div className="sf-tools">
          <label className="sf-search"><Search size={17} /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t('Rechercher')} aria-label={t('Rechercher un article')} /></label>
          <select value={sort} onChange={event => setSort(event.target.value as SortMode)} aria-label={t('Trier')}>
            <option value="recent">{t('Nouveautés')}</option><option value="price-asc">{t('Prix croissant')}</option><option value="price-desc">{t('Prix décroissant')}</option>
          </select>
        </div>
      </div>
      {categories.length > 2 && <div className="sf-categories">{categories.map(item => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item === 'Tout' ? t('Tout') : item}</button>)}</div>}
      {products.length
        ? <div className="sf-grid">{products.map(product => <StorefrontProductCard key={product.id} product={product} currency={store.currency} t={t} onAdd={add} onZoom={(productId, index) => setLightbox({ productId, index })} />)}</div>
        : <div className="sf-empty">{data.products.length
          ? <><p>{t('Aucun article ne correspond à cette recherche.')}</p><button type="button" className="sf-button is-quiet" onClick={() => { setSearch(''); setCategory('Tout') }}>{t('Afficher tous les articles')}</button></>
          : <p>{t('Aucun article en ligne pour le moment.')}</p>}</div>}
    </section>

    {landingPhotos.story && <section className="sf-section sf-story">
      <img src={landingPhotos.story} alt="" loading="lazy" />
      <div><h2>{t('La boutique au quotidien')}</h2><p>{t('Parcourez la boutique et trouvez vos pièces préférées.')}</p><a className="sf-button" href="#catalogue">{t('Voir les articles')}</a></div>
    </section>}

    <section id="commander" className="sf-steps"><div className="sf-section">
      <h2>{t('Comment commander')}</h2>
      <ol>
        <li><h3>{t('Choisissez')}</h3><p>{t('Sélectionnez vos articles, votre taille et votre couleur.')}</p></li>
        <li><h3>{t('Commandez')}</h3><p>{t('Indiquez votre nom, votre téléphone et votre adresse de livraison.')}</p></li>
        <li><h3>{t('Recevez')}</h3><p>{t('La boutique confirme la disponibilité avec vous, puis organise la livraison.')}</p></li>
      </ol>
    </div></section>

    <footer id="contact" className="sf-footer">
      {brand}
      <address>
        {identity?.phone && <a href={`tel:${identity.phone}`}><Phone size={16} /><bdi>{identity.phone}</bdi></a>}
        {whatsappHref && <a href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>}
        {identity?.address && <span><MapPin size={16} />{identity.address}</span>}
      </address>
      <small>© {new Date().getFullYear()} {store.name}. {t('Tous droits réservés.')}<br />{t('Boutique créée avec StylePro Manager')}</small>
    </footer>

    {itemCount > 0 && !cartOpen && <button type="button" className="sf-floating-cart" onClick={() => setCartOpen(true)}><ShoppingBag size={19} /><span>{t('Panier')} ({itemCount})</span><strong>{money(total)}</strong></button>}

    {lightbox && lightboxProduct && lightboxImages.length > 0 && (() => {
      const index = Math.min(lightbox.index, lightboxImages.length - 1)
      const show = (next: number) => setLightbox({ productId: lightboxProduct.id, index: (next + lightboxImages.length) % lightboxImages.length })
      return <div className="sf-lightbox" role="dialog" aria-modal="true" aria-label={t('Photos du produit')} onClick={() => setLightbox(null)}>
        <div className="sf-lightbox-head"><strong>{lightboxProduct.name}</strong><button type="button" autoFocus onClick={() => setLightbox(null)} aria-label={t('Fermer')}><X size={22} /></button></div>
        <div className="sf-lightbox-stage" onClick={event => event.stopPropagation()}>
          {lightboxImages.length > 1 && <button type="button" onClick={() => show(index - 1)} aria-label={t('Photo précédente')}><ChevronLeft size={26} /></button>}
          <img src={lightboxImages[index]} alt={`${lightboxProduct.name}, ${index + 1}`} />
          {lightboxImages.length > 1 && <button type="button" onClick={() => show(index + 1)} aria-label={t('Photo suivante')}><ChevronRight size={26} /></button>}
        </div>
        {lightboxImages.length > 1 && <div className="sf-lightbox-thumbs" onClick={event => event.stopPropagation()}>{lightboxImages.map((src, imageIndex) => <button type="button" key={src} aria-pressed={imageIndex === index} onClick={() => show(imageIndex)} aria-label={`${t('Photo')} ${imageIndex + 1}`}><img src={src} alt="" /></button>)}</div>}
      </div>
    })()}

    <div className="sf-toast" role="status">{notice && !cartOpen && <span>{notice}</span>}</div>

    {cartOpen && <div className="sf-drawer-backdrop" onClick={closeCart}><aside className="sf-drawer" role="dialog" aria-modal="true" aria-label={t('Mon panier')} onClick={event => event.stopPropagation()}>
      <div className="sf-drawer-head"><h2>{t('Mon panier')}{itemCount > 0 && ` (${itemCount})`}</h2><button type="button" autoFocus onClick={closeCart} aria-label={t('Fermer')}><X size={22} /></button></div>
      {orderNumber
        ? <div className="sf-order-sent" role="status"><CheckCircle2 size={44} /><h3>{t('Commande envoyée')}</h3><p>{t('Numéro de commande')} : <b>{orderNumber}</b></p><p>{t('La boutique confirmera la disponibilité et la livraison avec vous.')}</p><button type="button" className="sf-button" onClick={closeCart}>{t('Continuer mes achats')}</button></div>
        : !cart.length
          ? <div className="sf-empty"><p>{t('Votre panier est vide.')}</p><button type="button" className="sf-button" onClick={closeCart}>{t('Voir les articles')}</button></div>
          : <>
            <ul className="sf-cart-lines">{cart.map(line => <li key={line.variant.id}>
              {line.product.images?.[0] ? <img src={line.product.images[0]} alt="" /> : <span className="sf-cart-noimage"><ShoppingBag size={20} /></span>}
              <div><b>{line.product.name}</b><span>{[line.variant.size, line.variant.color].filter(Boolean).join(', ') || t('Standard')}</span><strong>{money(Number(line.variant.sale_price) * line.quantity)}</strong></div>
              <div className="sf-qty"><button type="button" onClick={() => changeQty(line.variant.id, -1)} aria-label={t('Diminuer la quantité')}><Minus size={15} /></button><b>{line.quantity}</b><button type="button" disabled={line.quantity >= line.variant.available} onClick={() => changeQty(line.variant.id, 1)} aria-label={t('Augmenter la quantité')}><Plus size={15} /></button></div>
            </li>)}</ul>
            <form className="sf-checkout" onSubmit={event => void submitOrder(event)} noValidate>
              <label>{t('Votre nom')}<input value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={t('Nom et prénom')} autoComplete="name" /></label>
              <label>{t('Téléphone')}<input value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} placeholder="05 / 06 / 07" inputMode="tel" autoComplete="tel" /></label>
              <label>{t('Wilaya de livraison')}<select value={selectedWilaya} onChange={event => setSelectedWilaya(event.target.value)}><option value="">{t('Choisir une wilaya')}</option>{shippingRates.map(rate => <option key={rate.wilaya_code} value={rate.wilaya_code}>{rate.wilaya_code} - {rate.wilaya_name}</option>)}</select></label>
              <label>{t('Adresse de livraison')}<input value={deliveryAddress} onChange={event => setDeliveryAddress(event.target.value)} placeholder={t('Adresse complète, commune')} autoComplete="street-address" maxLength={500} /></label>
              {shippingRates.length === 0 && <p className="sf-order-error">{t('La livraison en ligne n’est pas encore configurée. Contactez la boutique pour commander.')}</p>}
              <dl>
                <div><dt>{t('Sous-total')}</dt><dd>{money(total)}</dd></div>
                {selectedRate && <div><dt>{t('Livraison vers')} {selectedRate.wilaya_name}</dt><dd>{money(shippingPrice)}</dd></div>}
                <div className="is-total"><dt>{t('Total avec livraison')}</dt><dd>{selectedRate ? money(total + shippingPrice) : '…'}</dd></div>
              </dl>
              {orderError && <p className="sf-order-error" role="alert">{orderError}</p>}
              <button type="submit" className="sf-button" disabled={submitting || shippingRates.length === 0}>{t(submitting ? 'Envoi de la commande…' : 'Envoyer ma commande')}</button>
              <small>{t('La boutique confirmera la disponibilité et la livraison avec vous.')}</small>
            </form>
          </>}
    </aside></div>}
  </div>
}
