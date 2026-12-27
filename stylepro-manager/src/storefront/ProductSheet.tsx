import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Heart, MessageCircle, Share2, ShoppingBag, X } from 'lucide-react'
import AddButton from './AddButton'
import Modal from './Modal'
import { inStock } from './shop'
import type { Money, Product, Translate, Variant, Word } from './shop'

type Props = {
  product: Product
  similar: Product[]
  size: string
  favorite: boolean
  whatsappHref: string
  cartCount: number
  t: Translate
  word: Word
  money: Money
  onAdd: (product: Product, variant: Variant) => void
  onFavorite: (product: Product) => void
  onOpen: (product: Product) => void
  onOpenCart: () => void
  onClose: () => void
}

export default function ProductSheet({ product, similar, size, favorite, whatsappHref, cartCount, t, word, money, onAdd, onFavorite, onOpen, onOpenCart, onClose }: Props) {
  const stock = inStock(product)
  const [selectedId, setSelectedId] = useState(() => (stock.find(variant => size && variant.size === size) ?? stock[0] ?? product.variants[0]).id)
  const [photo, setPhoto] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const [shared, setShared] = useState(false)
  const track = useRef<HTMLDivElement>(null)
  const selected = product.variants.find(variant => variant.id === selectedId) ?? product.variants[0]
  const colors = [...new Set(product.variants.map(variant => variant.color || ''))]
  const color = selected.color || ''
  const sizes = product.variants.filter(variant => (variant.color || '') === color)
  const link = `${window.location.origin}${window.location.pathname}?article=${product.id}`

  function chooseColor(next: string) {
    const options = product.variants.filter(variant => (variant.color || '') === next)
    // Keep the size already picked when it exists in the new colour.
    const match = options.find(variant => variant.size === selected.size && variant.available > 0) ?? options.find(variant => variant.available > 0) ?? options[0]
    if (match) setSelectedId(match.id)
  }
  function showPhoto(index: number) {
    const next = (index + product.images.length) % product.images.length
    setPhoto(next)
    const strip = track.current
    const target = strip?.children[next] as HTMLElement | undefined
    if (strip && target) strip.scrollTo({ left: target.offsetLeft - strip.offsetLeft, behavior: 'smooth' })
  }
  async function share() {
    try {
      if (navigator.share) { await navigator.share({ title: product.name, url: link }); return }
      await navigator.clipboard.writeText(link)
      setShared(true)
      window.setTimeout(() => setShared(false), 2000)
    } catch { /* the customer closed the share menu */ }
  }

  return <Modal className={`sf-sheet${zoomed ? ' is-zoomed' : ''}`} label={product.name} onClose={() => { if (zoomed) setZoomed(false); else onClose() }}>
    <div className="sf-sheet-panel">
      <button type="button" className="sf-round sf-sheet-close" onClick={() => { if (zoomed) setZoomed(false); else onClose() }} aria-label={t('Fermer')}><X size={21} /></button>
      <div className="sf-gallery">
        {product.images.length
          ? <div className="sf-gallery-track" ref={track} onScroll={event => { const strip = event.currentTarget; if (strip.clientWidth) setPhoto(Math.round(Math.abs(strip.scrollLeft) / strip.clientWidth)) }}>
            {product.images.map((src, index) => <button type="button" key={src} onClick={() => setZoomed(current => !current)} aria-label={`${t(zoomed ? 'Réduire la photo' : 'Agrandir la photo')} ${index + 1}`}><img src={src} alt={`${product.name}, ${index + 1}`} /></button>)}
          </div>
          : <div className="sf-gallery-empty"><ShoppingBag size={44} /></div>}
        {product.images.length > 1 && <>
          <button type="button" className="sf-round is-prev" onClick={() => showPhoto(photo - 1)} aria-label={t('Photo précédente')}><ChevronLeft size={21} /></button>
          <button type="button" className="sf-round is-next" onClick={() => showPhoto(photo + 1)} aria-label={t('Photo suivante')}><ChevronRight size={21} /></button>
          <div className="sf-dots">{product.images.map((src, index) => <button type="button" key={src} aria-current={index === photo} onClick={() => showPhoto(index)} aria-label={`${t('Photo')} ${index + 1}`} />)}</div>
        </>}
      </div>
      <div className="sf-sheet-info">
        {(product.brand || product.category) && <span className="sf-sheet-meta">{product.brand || word(product.category ?? '')}</span>}
        <h2 dir="auto">{product.name}</h2>
        <strong className="sf-sheet-price"><bdi>{money(Number(selected.sale_price))}</bdi>{selected.full_price && <s><bdi>{money(selected.full_price)}</bdi></s>}</strong>
        {product.description && <p dir="auto">{product.description}</p>}
        {(colors.length > 1 || color) && <fieldset className="sf-options"><legend>{t('Couleur')}</legend>
          {colors.map(option => <button type="button" key={option} aria-pressed={option === color} onClick={() => chooseColor(option)}>{option ? word(option) : t('Couleur standard')}</button>)}
        </fieldset>}
        {(sizes.length > 1 || selected.size) && <fieldset className="sf-options"><legend>{t('Taille')}</legend>
          {sizes.map(variant => <button type="button" key={variant.id} aria-pressed={variant.id === selected.id} disabled={variant.available <= 0} onClick={() => setSelectedId(variant.id)}>{variant.size ? word(variant.size) : t('Standard')}</button>)}
        </fieldset>}
        <div className="sf-sheet-actions">
          <AddButton label={t(selected.available > 0 ? 'Ajouter au panier' : 'Indisponible')} doneLabel={t('Ajouté au panier')} disabled={selected.available <= 0} onAdd={() => onAdd(product, selected)} />
          <button type="button" className="sf-heart" aria-pressed={favorite} aria-label={t('Favori')} onClick={() => onFavorite(product)}><Heart size={20} /></button>
        </div>
        {cartCount > 0 && <button type="button" className="sf-button is-soft" onClick={onOpenCart}>{t('Voir le panier')} ({cartCount})</button>}
        <div className="sf-sheet-links">
          {whatsappHref && <a href={`${whatsappHref}?text=${encodeURIComponent(`${t('Bonjour, je suis intéressé(e) par cet article :')} ${product.name}\n${link}`)}`} target="_blank" rel="noreferrer"><MessageCircle size={18} />{t('Poser une question')}</a>}
          <button type="button" onClick={() => void share()}><Share2 size={18} /><span aria-live="polite">{t(shared ? 'Lien copié' : 'Partager')}</span></button>
        </div>
      </div>
      {similar.length > 0 && <div className="sf-similar"><h3>{t('Dans le même style')}</h3><div>{similar.map(item => <button type="button" key={item.id} onClick={() => onOpen(item)}>
        <span className="sf-thumb">{item.images[0] ? <img src={item.images[0]} alt="" loading="lazy" /> : <ShoppingBag size={22} />}</span><b dir="auto">{item.name}</b><bdi>{money(Math.min(...item.variants.map(variant => Number(variant.sale_price))))}</bdi>
      </button>)}</div></div>}
    </div>
  </Modal>
}
