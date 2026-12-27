import type { ShopText } from './translations'

export type Variant = { id: string; sku: string; size: string | null; color: string | null; sale_price: number; available: number; /** Price before the promotion, when there is one. */ full_price?: number }
export type Product = { id: string; name: string; description: string | null; target_audience: string; image_url: string | null; images: string[]; category: string | null; brand: string | null; variants: Variant[] }
export type ShopStore = { id: string; name: string; currency: string }
export type ShopIdentity = { logo_url?: string | null; phone?: string | null; address?: string | null; whatsapp?: string | null; landing_theme?: string | null; meta_pixel_id?: string | null; tiktok_pixel_id?: string | null }
export type Promotion = { name: string; discount_type: 'percent' | 'amount'; discount_value: number; end_at: string; product_ids: string[] }
export type ShippingRate = { wilaya_code: string; wilaya_name: string; delivery_price: number }
export type CartLine = { variant: Variant; product: Product; quantity: number }
export type Translate = (value: ShopText) => string
/** Colours and categories typed by the shop owner. */
export type Word = (value: string) => string
export type Money = (value: number) => string

const ALL_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL']

export const inStock = (product: Product) => product.variants.filter(variant => variant.available > 0)
export const lowestPrice = (product: Product) => Math.min(...product.variants.map(variant => Number(variant.sale_price)))
export const hasSeveralPrices = (product: Product) => new Set(product.variants.map(variant => Number(variant.sale_price))).size > 1
const cents = (value: number) => Math.round(value * 100) / 100
/** Applies the best promotion of an article, with the same rule as the till and the database. */
export function withPromotion(product: Product, promotions: Promotion[]): Product {
  const offers = promotions.filter(promotion => promotion.product_ids.includes(product.id))
  if (!offers.length) return product
  return { ...product, variants: product.variants.map(variant => {
    const price = Number(variant.sale_price)
    const discount = Math.max(...offers.map(offer => offer.discount_type === 'percent' ? cents(price * Math.min(100, Math.max(0, Number(offer.discount_value))) / 100) : Math.min(price, Math.max(0, Number(offer.discount_value)))))
    return discount > 0 ? { ...variant, sale_price: cents(price - discount), full_price: price } : variant
  }) }
}
/** Biggest reduction of an article in percent, 0 without promotion. */
export const reduction = (product: Product) => Math.max(0, ...product.variants.map(variant => variant.full_price ? Math.round((1 - variant.sale_price / variant.full_price) * 100) : 0))
/** Lower case without accents, so "ete" finds "Été". */
export const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function matchesSearch(product: Product, query: string) {
  const text = normalize([product.name, product.brand, product.category, ...product.variants.map(variant => variant.color)].filter(Boolean).join(' '))
  return normalize(query).split(/\s+/).every(word => text.includes(word))
}

/** Sizes customers can really buy, letters first in wearing order, then numbers. */
export function availableSizes(products: Product[]) {
  const sizes = [...new Set(products.flatMap(inStock).map(variant => variant.size?.trim()).filter((size): size is string => Boolean(size)))]
  const rank = (size: string) => { const index = ALL_SIZES.indexOf(size.toUpperCase()); return index < 0 ? ALL_SIZES.length : index }
  return sizes.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'fr', { numeric: true }))
}

/** The only variant that fits the customer's size, or undefined when a choice is still needed. */
export function readyVariant(product: Product, size: string): Variant | undefined {
  const stock = inStock(product)
  if (stock.length === 1 && product.variants.length === 1) return stock[0]
  const fitting = size ? stock.filter(variant => variant.size === size) : []
  return fitting.length === 1 ? fitting[0] : undefined
}

/** Closest articles: same category first, then same brand, then similar price. */
export function similarProducts(products: Product[], references: Product[], limit: number) {
  if (!references.length) return []
  const excluded = new Set(references.map(product => product.id))
  const score = (product: Product) => Math.max(...references.map(reference =>
    (reference.category && reference.category === product.category ? 4 : 0) +
    (reference.brand && reference.brand === product.brand ? 2 : 0) +
    (reference.target_audience === product.target_audience ? 1 : 0) -
    Math.min(1, Math.abs(lowestPrice(reference) - lowestPrice(product)) / Math.max(1, lowestPrice(reference)))))
  return products.filter(product => !excluded.has(product.id) && inStock(product).length > 0)
    .map(product => ({ product, score: score(product) })).sort((a, b) => b.score - a.score).slice(0, limit).map(entry => entry.product)
}

// Private browsing can refuse storage: the shop must keep working without it.
export function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value) as T
  } catch { return fallback }
}
export function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}
