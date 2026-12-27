import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Heart, Home, MapPin, MessageCircle, Phone, Search, ShieldCheck, ShoppingBag, Store, Truck, UserCheck, X } from 'lucide-react'
import CartDrawer from './CartDrawer'
import Hero from './Hero'
import type { HeroSlide } from './Hero'
import ProductCard from './ProductCard'
import ProductSheet from './ProductSheet'
import { availableSizes, inStock, lowestPrice, matchesSearch, readStored, similarProducts, store as remember } from './shop'
import type { CartLine, Product, Variant } from './shop'
import { DEFAULT_STOREFRONT_THEME, STOREFRONT_THEMES, findStorefrontTheme, loadThemeFonts } from './themes'
import type { ShopLanguage, StorefrontThemeId } from './themes'
import { isShopText, translate, translateCatalogue, wilayaName } from './translations'
import type { ShopText } from './translations'
import { loadPixels, trackShop } from './pixels'
import { useShopData } from './useShopData'
import './themes.css'
import './storefront.css'

type SortMode = 'recent' | 'price-asc' | 'price-desc'
type StoredLine = { id: string; quantity: number }

const articleInUrl = () => new URLSearchParams(window.location.search).get('article') ?? ''
function urlWith(name: string, value: string) {
  const url = new URL(window.location.href)
  if (value) url.searchParams.set(name, value)
  else url.searchParams.delete(name)
  return url
}

export default function Storefront() {
  const storeId = window.location.pathname.split('/').filter(Boolean)[1] || ''
  const key = (name: string) => `stylepro-shop-${name}:${storeId}`
  const { data, error, retry } = useShopData(storeId)
  const [language, setLanguage] = useState<ShopLanguage>(() => {
    try { return localStorage.getItem('stylepro-language') === 'ar' ? 'ar' : 'fr' } catch { return 'fr' }
  })
  // ?theme=… lets the store owner try themes before saving one.
  const [preview, setPreview] = useState(() => findStorefrontTheme(new URLSearchParams(window.location.search).get('theme'))?.id)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState<SortMode>('recent')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [chosenSize, setChosenSize] = useState(() => readStored(key('size'), ''))
  const [favorites, setFavorites] = useState<string[]>(() => readStored(key('favorites'), []))
  const [seen, setSeen] = useState<string[]>(() => readStored(key('seen'), []))
  const [cart, setCart] = useState<StoredLine[]>(() => readStored(key('cart'), []))
  const [wilaya, setWilaya] = useState(() => readStored(key('wilaya'), ''))
  const [cartOpen, setCartOpen] = useState(false)
  const [articleId, setArticleId] = useState(articleInUrl)
  const searchInput = useRef<HTMLInputElement>(null)

  const t = (value: ShopText) => translate(language, value)
  const word = (value: string) => translateCatalogue(language, value)
  const save = <T,>(name: string, set: (value: T) => void, value: T) => { set(value); remember(key(name), value) }

  useEffect(() => {
    try { localStorage.setItem('stylepro-language', language) } catch { /* storage unavailable */ }
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
  }, [language])
  useEffect(() => {
    const onPop = () => setArticleId(articleInUrl())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // The last theme seen paints the loading screen in the right colours.
  const themeKey = `stylepro-shop-theme:${storeId}`
  const theme = findStorefrontTheme(preview) ?? findStorefrontTheme(data ? data.identity.landing_theme : readStored(themeKey, '')) ?? DEFAULT_STOREFRONT_THEME
  useEffect(() => {
    if (!data) return
    loadThemeFonts([theme])
    if (!preview) remember(themeKey, theme.id)
    document.title = data.store.name
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.querySelector('.storefront')!).getPropertyValue('--sf-bg').trim())
  }, [data, theme, preview, themeKey])

  const metaPixel = data?.identity.meta_pixel_id ?? ''
  const tiktokPixel = data?.identity.tiktok_pixel_id ?? ''
  // The owner trying themes is not a visitor.
  useEffect(() => { if (!preview) loadPixels(metaPixel, tiktokPixel) }, [metaPixel, tiktokPixel, preview])

  const catalogue = useMemo(() => data?.products ?? [], [data])
  const sizes = useMemo(() => availableSizes(catalogue), [catalogue])
  const size = sizes.includes(chosenSize) ? chosenSize : ''
  const categories = useMemo(() => [...new Set(catalogue.map(product => product.category).filter((name): name is string => Boolean(name)))]
    .map(name => ({ name, image: catalogue.find(product => product.category === name && product.images[0])?.images[0] })), [catalogue])
  const visible = useMemo(() => {
    const found = catalogue.filter(product =>
      (!favoritesOnly || favorites.includes(product.id)) &&
      (!category || product.category === category) &&
      (!size || inStock(product).some(variant => variant.size?.trim() === size || !variant.size)) &&
      (!search.trim() || matchesSearch(product, search)))
    if (sort === 'recent') return found
    return [...found].sort((a, b) => (lowestPrice(a) - lowestPrice(b)) * (sort === 'price-asc' ? 1 : -1))
  }, [catalogue, favoritesOnly, favorites, category, size, search, sort])
  // Lines are rebuilt from live data, so a sold-out article leaves a saved cart by itself.
  const lines = useMemo(() => cart.flatMap((line): CartLine[] => {
    for (const product of catalogue) {
      const variant = product.variants.find(item => item.id === line.id)
      if (variant) return variant.available > 0 ? [{ product, variant, quantity: Math.min(line.quantity, variant.available) }] : []
    }
    return []
  }), [cart, catalogue])
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)

  const frame = (content: ReactNode) => <div className="storefront sf-state" data-shop-theme={theme.id}>{content}</div>
  if (error) return frame(<><Store size={40} strokeWidth={1.4} /><h1>{t('Boutique indisponible')}</h1><p>{isShopText(error) ? t(error) : error}</p>{error !== 'Lien boutique invalide.' && <button type="button" className="sf-button" onClick={retry}>{t('Réessayer')}</button>}</>)
  if (!data) return frame(<div className="sf-loading" role="status"><i /><i /><i /><span>{t('Préparation de la boutique…')}</span></div>)

  const { store, identity, photos, rates, promotionsReady } = data
  const currency = language === 'ar' && store.currency === 'DZD' ? 'د.ج' : store.currency
  const money = (value: number) => `${value.toLocaleString('fr-DZ')} ${currency}`
  const phoneDigits = (identity.whatsapp || identity.phone || '').replace(/\D/g, '')
  // wa.me needs the country code: local Algerian numbers start with 0.
  const whatsappHref = phoneDigits ? `https://wa.me/${phoneDigits.startsWith('00') ? phoneDigits.slice(2) : phoneDigits.startsWith('0') ? `213${phoneDigits.slice(1)}` : phoneDigits}` : ''
  const copy = theme.copy[language]
  const withPhoto = catalogue.filter(product => product.images[0] && inStock(product).length > 0)
  const slides: HeroSlide[] = [...(photos.hero ? [{ src: photos.hero }] : []), ...withPhoto.map(product => ({ src: product.images[0], product }))].slice(0, theme.hero === 'poster' ? 8 : 5)
  const article = catalogue.find(product => product.id === articleId)
  const recent = seen.map(id => catalogue.find(product => product.id === id)).filter((product): product is Product => Boolean(product)).slice(0, 6)
  const rate = rates.find(item => item.wilaya_code === wilaya)
  const filtered = Boolean(search.trim() || category || size || favoritesOnly)

  function openArticle(product: Product) {
    const url = urlWith('article', product.id)
    if (articleId) window.history.replaceState(window.history.state, '', url)
    else window.history.pushState({ shopArticle: true }, '', url)
    setCartOpen(false)
    setArticleId(product.id)
    trackShop('ViewContent', { ids: [product.id], value: lowestPrice(product), currency: store.currency })
    save('seen', setSeen, [product.id, ...seen.filter(id => id !== product.id)].slice(0, 12))
  }
  function closeArticle() {
    // The phone's back button and the close button must do the same thing.
    if ((window.history.state as { shopArticle?: boolean } | null)?.shopArticle) window.history.back()
    else window.history.replaceState(null, '', urlWith('article', ''))
    setArticleId('')
  }
  function setQuantity(id: string, quantity: number) {
    save('cart', setCart, quantity > 0 ? cart.map(line => line.id === id ? { ...line, quantity } : line) : cart.filter(line => line.id !== id))
  }
  function add(product: Product, variant: Variant) {
    trackShop('AddToCart', { ids: [product.id], value: Number(variant.sale_price), currency: store.currency })
    const existing = lines.find(line => line.variant.id === variant.id)
    save('cart', setCart, existing
      ? cart.map(line => line.id === variant.id ? { ...line, quantity: Math.min(variant.available, existing.quantity + 1) } : line)
      : [...cart.filter(line => line.id !== variant.id), { id: variant.id, quantity: 1 }])
  }
  const toggleFavorite = (product: Product) => save('favorites', setFavorites, favorites.includes(product.id) ? favorites.filter(id => id !== product.id) : [...favorites, product.id])
  const toCatalogue = () => document.getElementById('catalogue')?.scrollIntoView()
  function showFavorites() { setFavoritesOnly(current => !current); toCatalogue() }
  function showAll() { setSearch(''); setCategory(''); setFavoritesOnly(false); save('size', setChosenSize, '') }
  function choosePreview(id: StorefrontThemeId) { setPreview(id); window.history.replaceState(window.history.state, '', urlWith('theme', id)) }

  const brand = <a className="sf-brand" href="#top">{identity.logo_url ? <img src={identity.logo_url} alt="" /> : <span className="sf-brand-mark"><Store size={20} /></span>}<b dir="auto">{store.name}</b></a>
  const searchBox = <label className="sf-search"><Search size={19} /><input ref={searchInput} type="search" enterKeyHint="search" value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.currentTarget.blur(); toCatalogue() } }} placeholder={t('Nom, marque ou couleur')} aria-label={t('Rechercher un article')} />{search && <button type="button" onClick={() => setSearch('')} aria-label={t('Effacer')}><X size={17} /></button>}</label>
  const card = (product: Product) => <ProductCard key={product.id} product={product} size={size} favorite={favorites.includes(product.id)} t={t} word={word} money={money} onOpen={openArticle} onAdd={add} onFavorite={toggleFavorite} />

  return <div className="storefront" id="top" data-shop-theme={theme.id}>
    <header className="sf-header">
      {brand}
      <nav aria-label={t('Menu de la boutique')}><a href="#catalogue">{t('Articles')}</a><a href="#livraison">{t('Livraison')}</a><a href="#contact">{t('Contact')}</a></nav>
      <div className="sf-header-actions">
        <button type="button" className="sf-language" lang={language === 'fr' ? 'ar' : 'fr'} onClick={() => setLanguage(language === 'fr' ? 'ar' : 'fr')}>{language === 'fr' ? 'العربية' : 'Français'}</button>
        <button type="button" className="sf-round sf-desktop" aria-pressed={favoritesOnly} onClick={showFavorites} aria-label={t('Favoris')}><Heart size={20} />{favorites.length > 0 && <b>{favorites.length}</b>}</button>
        <button type="button" className="sf-round sf-desktop" onClick={() => setCartOpen(true)} aria-label={t('Panier')}><ShoppingBag size={20} />{itemCount > 0 && <b key={itemCount}>{itemCount}</b>}</button>
      </div>
    </header>

    <Hero key={theme.id} layout={theme.hero} title={copy.title ?? store.name} text={copy.text} slides={slides} whatsappHref={whatsappHref} search={searchBox} t={t} money={money} onOpen={openArticle} />

    <ul className="sf-facts">
      <li><Truck size={22} /><span>{rates.length ? (language === 'ar' ? `التوصيل إلى ${rates.length} ولاية` : `Livraison vers ${rates.length} wilaya${rates.length > 1 ? 's' : ''}`) : t('Livraison organisée par la boutique')}</span></li>
      <li><UserCheck size={22} /><span>{t('Commande sans créer de compte')}</span></li>
      <li><ShieldCheck size={22} /><span>{t('Confirmation par la boutique')}</span></li>
    </ul>

    <section id="catalogue" className="sf-section sf-catalogue">
      <div className="sf-catalogue-head">
        <h2>{t(favoritesOnly ? 'Vos favoris' : 'Nos articles')}</h2>
        {theme.hero !== 'compact' && searchBox}
        <select value={sort} onChange={event => setSort(event.target.value as SortMode)} aria-label={t('Trier')}>
          <option value="recent">{t('Nouveautés')}</option><option value="price-asc">{t('Prix croissant')}</option><option value="price-desc">{t('Prix décroissant')}</option>
        </select>
      </div>
      {categories.length > 1 && <div className="sf-categories">
        <button type="button" aria-pressed={!category} onClick={() => setCategory('')}>{t('Tout')}</button>
        {categories.map(item => <button type="button" key={item.name} aria-pressed={category === item.name} onClick={() => setCategory(category === item.name ? '' : item.name)}>{item.image && <img src={item.image} alt="" loading="lazy" />}{word(item.name)}</button>)}
      </div>}
      {sizes.length > 1 && <fieldset className="sf-size">
        <legend>{t('Votre taille')}</legend>
        <div><button type="button" aria-pressed={!size} onClick={() => save('size', setChosenSize, '')}>{t('Toutes')}</button>
          {sizes.map(item => <button type="button" key={item} aria-pressed={size === item} onClick={() => save('size', setChosenSize, size === item ? '' : item)}>{word(item)}</button>)}</div>
        <p>{t('La boutique retient votre taille et ne montre que les articles disponibles.')}</p>
      </fieldset>}
      {filtered && visible.length > 0 && <p className="sf-count" role="status">{visible.length} {t(visible.length > 1 ? 'articles' : 'article')} <button type="button" className="sf-link" onClick={showAll}>{t('Afficher tous les articles')}</button></p>}
      {visible.length
        ? <div className="sf-grid">{visible.map(card)}</div>
        : <div className="sf-empty">{favoritesOnly ? <Heart size={44} strokeWidth={1.3} /> : <Search size={44} strokeWidth={1.3} />}
          <p>{t(!catalogue.length ? 'Aucun article en ligne pour le moment.' : favoritesOnly && !favorites.length ? 'Touchez le cœur d’un article pour le retrouver ici.' : 'Aucun article ne correspond à votre recherche.')}</p>
          {catalogue.length > 0 && <button type="button" className="sf-button is-soft" onClick={showAll}>{t('Afficher tous les articles')}</button>}</div>}
    </section>

    {recent.length > 1 && <section className="sf-section sf-recent sf-similar"><h2>{t('Vus récemment')}</h2><div>{recent.map(product => <button type="button" key={product.id} onClick={() => openArticle(product)}>
      <span className="sf-thumb">{product.images[0] ? <img src={product.images[0]} alt="" loading="lazy" /> : <ShoppingBag size={22} />}</span><b dir="auto">{product.name}</b><bdi>{money(lowestPrice(product))}</bdi>
    </button>)}</div></section>}

    {photos.story && <section className="sf-section sf-story">
      <img src={photos.story} alt="" loading="lazy" />
      <div><h2>{t('La boutique au quotidien')}</h2><p>{t('Parcourez la boutique et trouvez vos pièces préférées.')}</p><a className="sf-button" href="#catalogue">{t('Voir les articles')}</a></div>
    </section>}

    <section id="livraison" className={`sf-section sf-delivery${rates.length ? '' : ' is-single'}`}>
      <div className="sf-steps">
        <h2>{t('Comment commander')}</h2>
        <ol>
          <li><h3>{t('Choisissez')}</h3><p>{t('Sélectionnez vos articles, votre taille et votre couleur.')}</p></li>
          <li><h3>{t('Commandez')}</h3><p>{t('Indiquez votre nom, votre téléphone et votre adresse de livraison.')}</p></li>
          <li><h3>{t('Recevez')}</h3><p>{t('La boutique confirme la disponibilité avec vous, puis organise la livraison.')}</p></li>
        </ol>
      </div>
      {rates.length > 0 && <div className="sf-estimate">
        <Truck size={34} strokeWidth={1.5} />
        <h2>{t('La livraison chez vous')}</h2>
        <p>{t('Choisissez votre wilaya pour connaître le prix.')}</p>
        <select value={rate ? wilaya : ''} onChange={event => save('wilaya', setWilaya, event.target.value)} aria-label={t('Wilaya de livraison')}>
          <option value="">{t('Choisir une wilaya')}</option>{rates.map(item => <option key={item.wilaya_code} value={item.wilaya_code}>{item.wilaya_code} {wilayaName(language, item.wilaya_code, item.wilaya_name)}</option>)}
        </select>
        <div role="status">{rate && <p key={rate.wilaya_code}><span>{t('Prix de la livraison')}</span><strong><bdi>{Number(rate.delivery_price) ? money(Number(rate.delivery_price)) : t('Offerte')}</bdi></strong><small>{t('Ce prix sera déjà rempli dans votre commande.')}</small></p>}</div>
      </div>}
    </section>

    <footer id="contact" className="sf-footer"><div className="sf-section">
      {brand}
      <address>
        {identity.phone && <a href={`tel:${identity.phone}`}><Phone size={18} /><bdi>{identity.phone}</bdi></a>}
        {whatsappHref && <a href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle size={18} />WhatsApp</a>}
        {identity.address && <span><MapPin size={18} /><bdi>{identity.address}</bdi></span>}
      </address>
      <small>© {new Date().getFullYear()} <bdi>{store.name}</bdi>. {t('Tous droits réservés.')} {t('Boutique créée avec StylePro Manager')}.</small>
    </div></footer>

    <nav className="sf-tabbar" aria-label={t('Menu de la boutique')}>
      <a href="#top"><Home size={21} /><span>{t('Accueil')}</span></a>
      <button type="button" onClick={() => searchInput.current?.focus()}><Search size={21} /><span>{t('Rechercher')}</span></button>
      <button type="button" aria-pressed={favoritesOnly} onClick={showFavorites}><Heart size={21} />{favorites.length > 0 && <b>{favorites.length}</b>}<span>{t('Favoris')}</span></button>
      <button type="button" onClick={() => setCartOpen(true)}><ShoppingBag size={21} />{itemCount > 0 && <b key={itemCount}>{itemCount}</b>}<span>{t('Panier')}</span></button>
    </nav>

    {preview && <aside className="sf-preview" aria-label={t('Thèmes à essayer')}><p>{t('Aperçu : vos clients ne voient pas ce thème.')}</p><div>{STOREFRONT_THEMES.map(item => <button type="button" key={item.id} data-shop-theme={item.id} aria-pressed={item.id === theme.id} onClick={() => choosePreview(item.id)}><i />{language === 'ar' ? item.nameAr : item.name}</button>)}</div></aside>}

    {article && !cartOpen && <ProductSheet key={article.id} product={article} similar={similarProducts(catalogue, [article], 4)} size={size} favorite={favorites.includes(article.id)} whatsappHref={whatsappHref} cartCount={itemCount} t={t} word={word} money={money}
      onAdd={add} onFavorite={toggleFavorite} onOpen={openArticle} onOpenCart={() => { closeArticle(); setCartOpen(true) }} onClose={closeArticle} />}
    {cartOpen && <CartDrawer storeId={storeId} currency={store.currency} language={language} lines={lines} suggestions={similarProducts(catalogue, lines.map(line => line.product), 3)} rates={rates} promotionsReady={promotionsReady} wilaya={wilaya} t={t} word={word} money={money}
      onWilaya={code => save('wilaya', setWilaya, code)} onQuantity={setQuantity} onOpen={openArticle} onOrdered={(number, value) => { trackShop('Purchase', { ids: [...new Set(lines.map(line => line.product.id))], value, currency: store.currency, order: number }); save('cart', setCart, []) }} onClose={() => setCartOpen(false)} />}
  </div>
}
