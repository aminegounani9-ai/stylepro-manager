import { useState } from 'react'
import { ChevronLeft, ChevronRight, ShoppingBag } from 'lucide-react'
import type { Product, Variant } from './Storefront'

type Props = {
  product: Product
  currency: string
  t: (value: string) => string
  onAdd: (product: Product, variant: Variant) => void
  onZoom: (productId: string, index: number) => void
}

export default function StorefrontProductCard({ product, currency, t, onAdd, onZoom }: Props) {
  const images = product.images ?? []
  const [imageIndex, setImageIndex] = useState(0)
  const firstAvailable = product.variants.find(variant => variant.available > 0) ?? product.variants[0]
  const [variantId, setVariantId] = useState(firstAvailable?.id ?? '')
  const selected = product.variants.find(variant => variant.id === variantId) ?? firstAvailable
  const hasStock = product.variants.some(variant => variant.available > 0)
  const colors = [...new Set(product.variants.map(variant => variant.color || ''))]
  const selectedColor = selected?.color || ''
  const sizes = product.variants.filter(variant => (variant.color || '') === selectedColor)
  const move = (delta: number) => setImageIndex(current => (current + delta + images.length) % images.length)

  function chooseColor(color: string) {
    const inColor = product.variants.filter(variant => (variant.color || '') === color)
    // Keep the size the customer already picked when it exists in the new colour.
    const next = inColor.find(variant => variant.size === selected?.size && variant.available > 0)
      ?? inColor.find(variant => variant.available > 0) ?? inColor[0]
    if (next) setVariantId(next.id)
  }

  return <article className={`sf-product${hasStock ? '' : ' is-out'}`}>
    <div className="sf-product-media">
      {images.length
        ? <button type="button" className="sf-product-photo" onClick={() => onZoom(product.id, imageIndex)} aria-label={`${t('Agrandir la photo')} : ${product.name}`}>
          <img src={images[imageIndex] ?? images[0]} alt={product.name} loading="lazy" />
        </button>
        : <div className="sf-product-empty"><ShoppingBag size={30} /></div>}
      {!hasStock && <span className="sf-product-badge">{t('Rupture de stock')}</span>}
      {images.length > 1 && <div className="sf-product-nav">
        <button type="button" onClick={() => move(-1)} aria-label={t('Photo précédente')}><ChevronLeft size={17} /></button>
        <span>{imageIndex + 1}/{images.length}</span>
        <button type="button" onClick={() => move(1)} aria-label={t('Photo suivante')}><ChevronRight size={17} /></button>
      </div>}
    </div>
    <div className="sf-product-body">
      <div className="sf-product-title">
        <h3>{product.name}</h3>
        {(product.brand || product.category) && <span>{product.brand || product.category}</span>}
      </div>
      {product.description && <p className="sf-product-text" dir="auto">{product.description}</p>}
      {(colors.length > 1 || selectedColor) && <fieldset className="sf-options">
        <legend>{t('Couleur')}</legend>
        {colors.map(color => <button type="button" key={color} aria-pressed={color === selectedColor} onClick={() => chooseColor(color)}>{color || t('Couleur standard')}</button>)}
      </fieldset>}
      {(sizes.length > 1 || selected?.size) && <fieldset className="sf-options">
        <legend>{t('Taille')}</legend>
        {sizes.map(variant => <button type="button" key={variant.id} aria-pressed={variant.id === selected?.id} disabled={variant.available <= 0} onClick={() => setVariantId(variant.id)}>{variant.size || t('Standard')}</button>)}
      </fieldset>}
      {selected && <div className="sf-product-buy">
        <strong>{Number(selected.sale_price).toLocaleString('fr-DZ')} {currency}</strong>
        <button type="button" className="sf-button" disabled={selected.available <= 0} onClick={() => onAdd(product, selected)}>{t(selected.available > 0 ? 'Ajouter au panier' : 'Indisponible')}</button>
      </div>}
    </div>
  </article>
}
