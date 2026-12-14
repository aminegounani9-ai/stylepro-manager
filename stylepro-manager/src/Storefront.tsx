import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, ShoppingBag, Search, X, Plus, Minus, Store, ShieldCheck, Truck, MessageCircle, Phone, MapPin, Maximize2, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from './lib/supabase'
import './storefront.css'

type Variant = { id: string; sku: string; size: string | null; color: string | null; sale_price: number; available: number }
type Product = { id: string; name: string; description: string | null; target_audience: string; image_url: string | null; images?: string[]; category: string | null; brand: string | null; variants: Variant[] }
type StorefrontData = { store: { id: string; name: string; currency: string }; products: Product[] }
type ShopIdentity = { logo_url?: string | null; phone?: string | null; address?: string | null; whatsapp?: string | null }
type CartLine = { variant: Variant; product: Product; quantity: number }
type ShippingRate = { wilaya_code: string; wilaya_name: string; delivery_price: number }

type ShopLanguage = 'fr' | 'ar'
const SHOP_AR: Record<string, string> = {
  'NOUVELLE COLLECTION · Découvrez nos articles disponibles':'تشكيلة جديدة · اكتشف منتجاتنا المتاحة',
  'COLLECTION & STYLE':'الأناقة والتشكيلة','Catalogue':'الكتالوج','Notre boutique':'متجرنا','Panier':'السلة',
  'STYLE • QUALITÉ • ÉLÉGANCE':'الأناقة • الجودة • التميز','Trouvez votre':'اكتشف','style unique.':'أسلوبك الفريد.',
  'Explorez notre sélection et choisissez vos tailles et couleurs préférées. Votre prochain coup de cœur vous attend.':'اكتشف تشكيلتنا واختر المقاسات والألوان التي تفضلها. اختيارك القادم بانتظارك.',
  'Explorer la collection':'اكتشف التشكيلة','Articles sélectionnés':'منتجات مختارة','Contact direct boutique':'تواصل مباشر مع المتجر',
  'LA SÉLECTION':'مختاراتنا','Nos articles':'منتجاتنا','Des pièces disponibles, prêtes à être commandées.':'منتجات متاحة وجاهزة للطلب.',
  'Rechercher un article…':'ابحث عن منتج…','Tout':'الكل','Disponible':'متوفر','Rupture de stock':'نفد من المخزون','Indisponible':'غير متوفر','COLLECTION':'التشكيلة',
  'Standard':'قياسي','Couleur standard':'لون قياسي','dispo.':'متاح','Aucun article disponible pour cette recherche.':'لا توجد منتجات متاحة لهذا البحث.',
  'VOTRE BOUTIQUE EN LIGNE':'متجرك الإلكتروني','Un choix simple.':'اختيار سهل.','Un style qui vous ressemble.':'أسلوب يعبر عنك.',
  'Choisissez vos articles, tailles et couleurs, puis envoyez votre demande à la boutique. La disponibilité finale et les modalités de livraison seront confirmées directement par notre équipe.':'اختر منتجاتك ومقاساتك وألوانك، ثم أرسل طلبك إلى المتجر. سيؤكد فريقنا التوفر النهائي وتفاصيل التوصيل مباشرة.',
  'MERCI POUR VOTRE VISITE':'شكراً لزيارتكم',
  'LES COUPS DE CŒUR':'اختيارات مميزة','Découvrez nos univers':'اكتشفوا تشكيلاتنا',
  'Mode & nouveautés':'الأزياء والجديد','Les essentiels':'القطع الأساسية','Sélection boutique':'مختارات المتجر',
  'Une sélection pensée pour vous':'تشكيلة مختارة بعناية من أجلكم','Voir les articles':'شاهد المنتجات',
  'LE STYLE AU QUOTIDIEN':'أناقة كل يوم','Des détails qui font la différence':'تفاصيل تصنع الفرق',
  'Parcourez la boutique et trouvez vos pièces préférées.':'تصفحوا المتجر واكتشفوا القطع التي تناسبكم.',
  'Commande simple':'طلب سهل','Choix des tailles':'اختيار المقاسات','Livraison organisée':'توصيل منظم','Tous droits réservés.':'جميع الحقوق محفوظة.','VOTRE SÉLECTION':'اختياراتك','Mon panier':'سلتي',
  'Votre nom':'اسمك','Nom et prénom':'الاسم واللقب','Téléphone':'الهاتف','Wilaya de livraison':'ولاية التوصيل',
  'Choisir une wilaya':'اختر الولاية','Adresse de livraison':'عنوان التوصيل','Adresse complète, commune…':'العنوان الكامل، البلدية…',
  'Livraison vers':'التوصيل إلى','Total avec livraison':'الإجمالي مع التوصيل','Envoyer ma demande':'إرسال طلبي',
  'Votre demande sera enregistrée dans la boutique. La disponibilité et la livraison seront confirmées par l’équipe.':'سيتم تسجيل طلبك في المتجر. وسيتم تأكيد التوفر والتوصيل من طرف الفريق.',
  'Votre panier est vide.':'سلتك فارغة.','Article ajouté au panier':'تمت إضافة المنتج إلى السلة',
  'Renseignez votre nom, téléphone, adresse et panier.':'يرجى إدخال الاسم والهاتف والعنوان واختيار المنتجات.',
  'Envoi de la commande…':'جارٍ إرسال الطلب…','Impossible d’envoyer la commande.':'تعذر إرسال الطلب.',
  'Lien boutique invalide.':'رابط المتجر غير صالح.','Cette boutique est introuvable ou indisponible.':'هذا المتجر غير موجود أو غير متاح.',
  'Impossible de charger la boutique.':'تعذر تحميل المتجر.','Préparation de la boutique…':'جارٍ تحضير المتجر…',
  'Boutique indisponible':'المتجر غير متاح','Aucun contenu disponible.':'لا يوجد محتوى متاح.',
  'Ajouter':'إضافة','Ajouter au panier':'أضف إلى السلة','Taille':'المقاس','Couleur':'اللون','Galerie boutique':'معرض المتجر','Powered by StylePro Manager':'مدعوم من StylePro Manager','YOUR STYLE':'أسلوبك','YOUR STORY':'قصتك','NEW':'جديد','SEASON':'الموسم',
}

export default function Storefront() {
  const storeId = window.location.pathname.split('/').filter(Boolean)[1] || ''
  const [language, setLanguage] = useState<ShopLanguage>(() => (localStorage.getItem('stylepro-language') as ShopLanguage) === 'ar' ? 'ar' : 'fr')
  const t = (value: string) => language === 'ar' ? (SHOP_AR[value] || value) : value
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
  const [cart, setCart] = useState<CartLine[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([])
  const [selectedWilaya, setSelectedWilaya] = useState('')
  const [notice, setNotice] = useState('')
  const [galleryIndex, setGalleryIndex] = useState<Record<string, number>>({})
  const [lightbox, setLightbox] = useState<{ productId: string; index: number } | null>(null)

  useEffect(() => {
    if (!lightbox) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null)
      if (event.key === 'ArrowLeft') setLightbox(current => current ? { ...current, index: (current.index - 1 + (data?.products.find(p => p.id === current.productId)?.images?.length || 1)) % (data?.products.find(p => p.id === current.productId)?.images?.length || 1) } : null)
      if (event.key === 'ArrowRight') setLightbox(current => current ? { ...current, index: (current.index + 1) % (data?.products.find(p => p.id === current.productId)?.images?.length || 1) } : null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightbox, data])

  useEffect(() => {
    let alive = true
    const loadStorefront = async () => {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storeId)) {
        setError(t('Lien boutique invalide.'))
        setLoading(false)
        return
      }
      try {
        const { data: result, error: rpcError } = await supabase.rpc('get_public_storefront', { p_store_id: storeId })
        if (!alive) return
        if (rpcError) throw rpcError
        if (!result?.store) throw new Error(t('Cette boutique est introuvable ou indisponible.'))
        const storefrontProducts = await Promise.all(((result.products ?? []) as Product[]).map(async product => {
          const { data: files } = await supabase.storage.from('product-images').list(`${storeId}/${product.id}`, { limit: 30, sortBy: { column: 'name', order: 'asc' } })
          const storedImages = (files ?? []).filter(file => file.name && !file.name.startsWith('.')).map(file => supabase.storage.from('product-images').getPublicUrl(`${storeId}/${product.id}/${file.name}`).data.publicUrl)
          const images = [...new Set([...(product.image_url ? [product.image_url] : []), ...storedImages])]
          return { ...product, images }
        }))
        setData({ ...(result as StorefrontData), products: storefrontProducts })
        const [{ data: identityResult }, { data: landingFiles }] = await Promise.all([
          supabase.rpc('get_public_store_identity', { p_store_id: storeId }),
          supabase.storage.from('store-logos').list(`${storeId}/landing`, { limit: 8, sortBy: { column: 'name', order: 'asc' } }),
        ])
        if (identityResult && typeof identityResult === 'object') setIdentity(identityResult as ShopIdentity)
        setLandingPhotos(Object.fromEntries((landingFiles ?? []).filter(file => file.name && !file.name.startsWith('.')).map(file => [file.name.replace(/\\.[^.]+$/, ''), `${supabase.storage.from('store-logos').getPublicUrl(`${storeId}/landing/${file.name}`).data.publicUrl}?v=${encodeURIComponent(file.updated_at || file.created_at || '')}`])))
        const { data: rates, error: ratesError } = await supabase
          .from('store_shipping_rates')
          .select('wilaya_code,wilaya_name,delivery_price')
          .eq('store_id', storeId)
          .eq('is_active', true)
          .order('wilaya_code')
        if (ratesError) throw ratesError
        setShippingRates((rates ?? []) as ShippingRate[])
      } catch (reason: unknown) {
        if (alive) setError(reason instanceof Error ? t(reason.message) : t('Impossible de charger la boutique.'))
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
  const whatsappNumber = (identity?.whatsapp || identity?.phone || '').replace(/\D/g, '')
  const whatsappHref = whatsappNumber ? `https://wa.me/${whatsappNumber}` : ''
  const heroPhoto = landingPhotos.hero
  const storyPhoto = landingPhotos.story

  function add(product: Product, variant: Variant) {
    if (variant.available <= 0) return
    setCart(current => {
      const existing = current.find(line => line.variant.id === variant.id)
      if (existing) return current.map(line => line.variant.id === variant.id ? { ...line, quantity: Math.min(variant.available, line.quantity + 1) } : line)
      return [...current, { product, variant, quantity: 1 }]
    })
    setCartPulse(true)
    window.setTimeout(() => setCartPulse(false), 850)
    setNotice(t('Article ajouté au panier'))
    window.setTimeout(() => setNotice(''), 1800)
  }
  function changeQty(id: string, delta: number) {
    setCart(current => current.map(line => line.variant.id === id ? { ...line, quantity: Math.max(0, Math.min(line.variant.available, line.quantity + delta)) } : line).filter(line => line.quantity > 0))
  }
  async function shareOrder() {
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim() || !selectedRate || cart.length === 0) {
      setNotice(t('Renseignez votre nom, téléphone, adresse et panier.'))
      return
    }
    setNotice(t('Envoi de la commande…'))
    const { data: result, error: submitError } = await supabase.rpc('submit_web_order', {
      p_store_id: storeId,
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_customer_note: `Livraison: ${selectedRate.wilaya_code} - ${selectedRate.wilaya_name} | Tarif: ${shippingPrice} ${data?.store.currency || 'DZD'}`,
      p_delivery_address: deliveryAddress.trim(),
      p_items: cart.map(line => ({ variant_id: line.variant.id, quantity: line.quantity })),
    })
    if (submitError) {
      setNotice(submitError.message || t('Impossible d’envoyer la commande.'))
      return
    }
    setCart([])
    setCartOpen(false)
    setCustomerName('')
    setCustomerPhone('')
    setDeliveryAddress('')
    setSelectedWilaya('')
    setNotice(language === 'ar' ? `تم إرسال الطلب رقم #${result.order_number} بنجاح!` : `Commande #${result.order_number} envoyée avec succès !`)
  }

  if (loading) return <main className="shop-state"><div className="shop-spinner" /><p>{t('Préparation de la boutique…')}</p></main>
  if (error || !data) return <main className="shop-state"><Store size={34}/><h1>{t('Boutique indisponible')}</h1><p>{error || t('Aucun contenu disponible.')}</p></main>

  return <div className="storefront">
    <div className="shop-announcement">{t('NOUVELLE COLLECTION · Découvrez nos articles disponibles')}</div>
    <header className="shop-header">
      <a className="shop-brand" href="#">{identity?.logo_url ? <img className="shop-brand-logo" src={identity.logo_url} alt={`Logo ${data.store.name}`} /> : <span className="shop-brand-mark"><Store size={20}/></span>}<span>{data.store.name}<small>{t('COLLECTION & STYLE')}</small></span></a>
      <nav><a href="#catalogue">{t('Catalogue')}</a><a href="#about">{t('Notre boutique')}</a></nav>
      <div className="shop-header-actions">{whatsappHref && <a className="shop-whatsapp-link" href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle size={17}/><span>WhatsApp</span></a>}<button className="shop-language-toggle" onClick={() => setLanguage(language === 'fr' ? 'ar' : 'fr')} aria-label={language === 'fr' ? 'Changer la langue' : 'تغيير اللغة'}>{language === 'fr' ? 'عربي' : 'FR'}</button><button className="shop-cart-button" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/> {t('Panier')} <b>{itemCount}</b></button></div>
    </header>
    <section className={`shop-hero${heroPhoto ? ' has-photo' : ''}`} style={heroPhoto ? { backgroundImage: `linear-gradient(90deg, rgba(27,39,31,.88), rgba(27,39,31,.46)), url("${heroPhoto}")` } : undefined}>
      <div className="shop-hero-copy"><span className="shop-eyebrow">{t('STYLE • QUALITÉ • ÉLÉGANCE')}</span><h1>{t('Trouvez votre')}<br/><em>{t('style unique.')}</em></h1><p>{t('Explorez notre sélection et choisissez vos tailles et couleurs préférées. Votre prochain coup de cœur vous attend.')}</p><a href="#catalogue" className="shop-primary">{t('Explorer la collection')} <ArrowRight size={17}/></a><div className="shop-trust"><span><ShieldCheck size={16}/> {t('Articles sélectionnés')}</span><span><Truck size={16}/> {t('Contact direct boutique')}</span></div></div>
      {!heroPhoto && <div className="shop-hero-art"><div className="shop-art-orbit"/><div className="shop-art-card"><ShoppingBag size={62}/><span>{t('YOUR STYLE')}<br/>{t('YOUR STORY')}</span></div><span className="shop-art-note">{t('NEW')}<br/>{t('SEASON')}</span></div>}
    </section>
    <main id="catalogue" className="shop-catalogue">
      <div className="shop-section-heading"><div><span className="shop-eyebrow">{t('LA SÉLECTION')}</span><h2>{t('Nos articles')}</h2><p>{t('Des pièces disponibles, prêtes à être commandées.')}</p></div><label className="shop-search"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Rechercher un article…')}/></label></div>
      <div className="shop-categories">{categories.map(item => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item === 'Tout' ? t('Tout') : item}</button>)}</div>
      {products.length ? <div className="shop-grid">{products.map(product => {
        const hasStock = product.variants.some(variant => variant.available > 0)
        return <article className={"shop-product" + (hasStock ? "" : " is-out-of-stock")} key={product.id}>
          <div className="shop-product-image">
            {(product.images?.length || product.image_url) ? <>
              <img src={(product.images?.[galleryIndex[product.id] ?? 0] || product.image_url || '')} alt={product.name} loading="lazy" onClick={() => setLightbox({ productId: product.id, index: galleryIndex[product.id] ?? 0 })} role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') setLightbox({ productId: product.id, index: galleryIndex[product.id] ?? 0 }) }} aria-label={language === 'ar' ? 'تكبير الصورة' : 'Agrandir la photo'}/>
              <button className="shop-image-zoom" type="button" onClick={() => setLightbox({ productId: product.id, index: galleryIndex[product.id] ?? 0 })} aria-label={language === 'ar' ? 'عرض الصورة كاملة' : 'Voir la photo en grand'}><Maximize2 size={16}/><span>{language === 'ar' ? 'تكبير' : 'Agrandir'}</span></button>
              {(product.images?.length || 0) > 1 && <div className="shop-gallery-controls">
                <button type="button" aria-label="Photo précédente" onClick={() => setGalleryIndex(current => ({ ...current, [product.id]: ((current[product.id] ?? 0) - 1 + (product.images?.length || 1)) % (product.images?.length || 1) }))}><ArrowRight className="gallery-prev" size={15}/></button>
                <span>{(galleryIndex[product.id] ?? 0) + 1} / {product.images?.length}</span>
                <button type="button" aria-label="Photo suivante" onClick={() => setGalleryIndex(current => ({ ...current, [product.id]: ((current[product.id] ?? 0) + 1) % (product.images?.length || 1) }))}><ArrowRight size={15}/></button>
              </div>}
            </> : <div className="shop-no-image"><ShoppingBag size={34}/><span>{product.name}</span></div>}
            <span className={"shop-stock-pill" + (hasStock ? "" : " is-out-of-stock")}>{t(hasStock ? 'Disponible' : 'Rupture de stock')}</span>
          </div><div className="shop-product-info"><div className="shop-product-overline">{product.brand || product.category || t('COLLECTION')}</div><h3>{product.name}</h3>{product.description && <p>{product.description}</p>}
            <div className="shop-variant-list">{product.variants.map(variant => {
              const available = variant.available > 0
              return <div className={"shop-variant" + (available ? "" : " is-unavailable")} key={variant.id}>
                <div className="shop-variant-details">
                  <span className="shop-variant-attributes"><b>{t('Taille')}: {variant.size || t('Standard')}</b><b>{t('Couleur')}: {variant.color || t('Couleur standard')}</b></span>
                  <small className={available ? "variant-available" : "variant-unavailable"}><i/>{t(available ? 'Disponible' : 'Indisponible')}</small>
                </div>
                <strong>{Number(variant.sale_price).toLocaleString('fr-DZ')} {data.store.currency}</strong>
                <button className="shop-add-to-cart" type="button" disabled={!available} onClick={() => add(product, variant)}><Plus size={15}/><span>{t('Ajouter au panier')}</span></button>
              </div>
            })}</div>
          </div></article>
      })}</div> : <div className="shop-empty">{t('Aucun article disponible pour cette recherche.')}</div>}
    </main>
    <section className="shop-story-strip">
      {storyPhoto && <div className="shop-story-image"><img src={storyPhoto} alt={t('LE STYLE AU QUOTIDIEN')} loading="lazy"/></div>}
      <div className="shop-story-copy"><span className="shop-eyebrow">{t('LE STYLE AU QUOTIDIEN')}</span><h2>{t('Une sélection pensée pour vous')}</h2><p>{t('Parcourez la boutique et trouvez vos pièces préférées.')}</p><a href="#catalogue">{t('Voir les articles')} <ArrowRight size={16}/></a></div>
    </section>
    <section className="shop-service-points">
      <div><ShieldCheck/><strong>{t('Commande simple')}</strong></div><div><ShoppingBag/><strong>{t('Choix des tailles')}</strong></div><div><Truck/><strong>{t('Livraison organisée')}</strong></div>
    </section>
    <section id="about" className="shop-about"><div><span className="shop-eyebrow">{t('VOTRE BOUTIQUE EN LIGNE')}</span><h2>{t('Un choix simple.')}<br/><em>{t('Un style qui vous ressemble.')}</em></h2></div><p>{t('Choisissez vos articles, tailles et couleurs, puis envoyez votre demande à la boutique. La disponibilité finale et les modalités de livraison seront confirmées directement par notre équipe.')}</p></section>
    <footer className="shop-footer"><a className="shop-brand" href="#">{identity?.logo_url ? <img className="shop-brand-logo" src={identity.logo_url} alt={`Logo ${data.store.name}`} /> : <span className="shop-brand-mark"><Store size={18}/></span>}<span>{data.store.name}<small>{t('MERCI POUR VOTRE VISITE')}</small></span></a><div className="shop-footer-contact">{identity?.phone && <a href={`tel:${identity.phone}`}><Phone size={14}/>{identity.phone}</a>}{identity?.address && <span><MapPin size={14}/>{identity.address}</span>}{whatsappHref && <a href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle size={14}/>WhatsApp</a>}</div><span>© {new Date().getFullYear()} {data.store.name}. {t('Tous droits réservés.')}</span><span>{t('Powered by StylePro Manager')}</span></footer>
    <button className={`shop-floating-cart${cartPulse ? ' is-pulsing' : ''}`} onClick={() => setCartOpen(true)} aria-label={t('Panier')}><ShoppingBag size={20}/><span>{t('Panier')}</span><b>{itemCount}</b></button>
    {lightbox && (() => {
      const currentProduct = data.products.find(product => product.id === lightbox.productId)
      const images = currentProduct?.images?.length ? currentProduct.images : currentProduct?.image_url ? [currentProduct.image_url] : []
      if (!currentProduct || !images.length) return null
      const index = Math.min(lightbox.index, images.length - 1)
      const move = (delta: number) => setLightbox(current => current ? { ...current, index: (index + delta + images.length) % images.length } : null)
      return <div className="shop-lightbox" role="dialog" aria-modal="true" aria-label={language === 'ar' ? 'معرض صور المنتج' : 'Galerie photo du produit'} onClick={() => setLightbox(null)}>
        <div className="shop-lightbox-panel" onClick={event => event.stopPropagation()}>
          <div className="shop-lightbox-header"><div><strong>{currentProduct.name}</strong><span>{index + 1} / {images.length}</span></div><button type="button" onClick={() => setLightbox(null)} aria-label={language === 'ar' ? 'إغلاق' : 'Fermer'}><X size={22}/></button></div>
          <div className="shop-lightbox-stage">
            {images.length > 1 && <button className="shop-lightbox-nav shop-lightbox-prev" type="button" onClick={() => move(-1)} aria-label={language === 'ar' ? 'الصورة السابقة' : 'Photo précédente'}><ChevronLeft size={28}/></button>}
            <img src={images[index]} alt={`${currentProduct.name} — ${index + 1}`} />
            {images.length > 1 && <button className="shop-lightbox-nav shop-lightbox-next" type="button" onClick={() => move(1)} aria-label={language === 'ar' ? 'الصورة التالية' : 'Photo suivante'}><ChevronRight size={28}/></button>}
          </div>
          {images.length > 1 && <div className="shop-lightbox-thumbs">{images.map((src, imageIndex) => <button type="button" key={`${src}-${imageIndex}`} className={imageIndex === index ? 'active' : ''} onClick={() => setLightbox(current => current ? { ...current, index: imageIndex } : null)} aria-label={`${language === 'ar' ? 'الصورة' : 'Photo'} ${imageIndex + 1}`}><img src={src} alt=""/></button>)}</div>}
          <p>{language === 'ar' ? 'اسحب أو استعمل الأسهم لمشاهدة باقي الصور' : 'Utilisez les flèches pour voir les autres photos'}</p>
        </div>
      </div>
    })()}
    {notice && <div className="shop-toast">{notice}</div>}
    {cartOpen && <div className="shop-drawer-backdrop" onClick={() => setCartOpen(false)}><aside className="shop-drawer" onClick={e => e.stopPropagation()}><div className="shop-drawer-head"><div><span className="shop-eyebrow">{t('VOTRE SÉLECTION')}</span><h2>{t('Mon panier')} ({itemCount})</h2></div><button onClick={() => setCartOpen(false)}><X/></button></div>{cart.length ? <><div className="shop-cart-lines">{cart.map(line => <div className="shop-cart-line" key={line.variant.id}><div><b>{line.product.name}</b><span>{line.variant.size || t('Standard')} · {line.variant.color || '—'}</span><strong>{(Number(line.variant.sale_price) * line.quantity).toLocaleString('fr-DZ')} {data.store.currency}</strong></div><div className="shop-qty"><button onClick={() => changeQty(line.variant.id, -1)}><Minus size={14}/></button><b>{line.quantity}</b><button onClick={() => changeQty(line.variant.id, 1)}><Plus size={14}/></button></div></div>)}</div><div className="shop-checkout"><label>{t('Votre nom')}<input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder={t('Nom et prénom')}/></label><label>{t('Téléphone')}<input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="05 / 06 / 07…" inputMode="tel" autoComplete="tel"/></label><label>{t('Wilaya de livraison')}<select value={selectedWilaya} onChange={e => setSelectedWilaya(e.target.value)} required><option value="">{t('Choisir une wilaya')}</option>{shippingRates.map(rate => <option key={rate.wilaya_code} value={rate.wilaya_code}>{rate.wilaya_code} - {rate.wilaya_name}</option>)}</select></label>{selectedRate && <div className="shop-shipping-price"><span><Truck size={15}/> {t('Livraison vers')} {selectedRate.wilaya_name}</span><strong>{shippingPrice.toLocaleString('fr-DZ')} {data.store.currency}</strong></div>}<label>{t('Adresse de livraison')}<input value={deliveryAddress} onChange={e => setDeliveryAddress(e.target.value)} placeholder={t('Adresse complète, commune…')} autoComplete="street-address" maxLength={500}/></label><div className="shop-total"><span>{t('Total avec livraison')}</span><strong>{orderTotal.toLocaleString('fr-DZ')} {data.store.currency}</strong></div><button className="shop-primary shop-submit" onClick={() => void shareOrder()} >{t('Envoyer ma demande')} <ArrowRight size={17}/></button><small>{t('Votre demande sera enregistrée dans la boutique. La disponibilité et la livraison seront confirmées par l’équipe.')}</small></div></> : <div className="shop-empty">{t('Votre panier est vide.')}</div>}</aside></div>}
  </div>
}
