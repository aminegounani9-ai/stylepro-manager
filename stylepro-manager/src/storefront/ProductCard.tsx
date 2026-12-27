import { Heart, ShoppingBag } from 'lucide-react'
import AddButton from './AddButton'
import { hasSeveralPrices, inStock, lowestPrice, readyVariant, reduction } from './shop'
import type { Money, Product, Translate, Variant, Word } from './shop'

type Props = {
  product: Product
  size: string
  favorite: boolean
  t: Translate
  word: Word
  money: Money
  onOpen: (product: Product) => void
  onAdd: (product: Product, variant: Variant) => void
  onFavorite: (product: Product) => void
}

export default function ProductCard({ product, size, favorite, t, word, money, onOpen, onAdd, onFavorite }: Props) {
  const ready = readyVariant(product, size)
  const available = inStock(product).length > 0
  const sizes = [...new Set(inStock(product).map(variant => variant.size).filter(Boolean))]
  const colors = [...new Set(inStock(product).map(variant => variant.color).filter(Boolean))]
  const off = reduction(product)
  const shown = ready ?? product.variants.find(variant => Number(variant.sale_price) === lowestPrice(product))
  const details = [colors.length > 1 ? `${colors.length} ${t('couleurs')}` : colors[0] && word(colors[0]), sizes.length ? sizes.slice(0, 5).join(' ') + (sizes.length > 5 ? '…' : '') : ''].filter(Boolean)

  return <article className={`sf-card${available ? '' : ' is-out'}`}>
    <div className="sf-card-media">
      <button type="button" className="sf-card-open" onClick={() => onOpen(product)} aria-label={`${t('Voir l’article')} : ${product.name}`}>
        {product.images[0] ? <img src={product.images[0]} alt="" loading="lazy" /> : <ShoppingBag size={34} />}
        {product.images[1] && <img className="sf-card-second" src={product.images[1]} alt="" loading="lazy" />}
      </button>
      {!available && <span className="sf-badge">{t('Rupture de stock')}</span>}
      {available && off > 0 && <span className="sf-badge is-promo"><bdi>−{off} %</bdi></span>}
      <button type="button" className="sf-heart" aria-pressed={favorite} aria-label={`${t('Favori')} : ${product.name}`} onClick={() => onFavorite(product)}><Heart size={19} /></button>
    </div>
    <div className="sf-card-body">
      <h3><button type="button" onClick={() => onOpen(product)}>{product.name}</button></h3>
      {details.length > 0 && <p>{details.map(detail => <span key={detail}>{detail}</span>)}</p>}
      <div className="sf-card-foot">
        <strong>{hasSeveralPrices(product) && <small>{t('dès')} </small>}<bdi>{money(ready ? Number(ready.sale_price) : lowestPrice(product))}</bdi>{shown?.full_price && <s><bdi>{money(shown.full_price)}</bdi></s>}</strong>
        {ready
          ? <AddButton label={ready.size && size ? `${t('Ajouter en')} ${ready.size}` : t('Ajouter')} doneLabel={t('Ajouté')} onAdd={() => onAdd(product, ready)} />
          : <button type="button" className="sf-button is-soft" disabled={!available} onClick={() => onOpen(product)}>{t(available ? 'Choisir' : 'Indisponible')}</button>}
      </div>
    </div>
  </article>
}
