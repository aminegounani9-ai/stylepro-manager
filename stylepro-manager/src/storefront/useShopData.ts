import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { withPromotion } from './shop'
import type { Product, Promotion, ShippingRate, ShopIdentity, ShopStore } from './shop'

export type ShopData = { store: ShopStore; products: Product[]; identity: ShopIdentity; photos: Record<string, string>; rates: ShippingRate[]; /** The database knows promotions and promo codes. */ promotionsReady: boolean }

const STORE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function withGallery(storeId: string, product: Product): Promise<Product> {
  const bucket = supabase.storage.from('product-images')
  const { data: files } = await bucket.list(`${storeId}/${product.id}`, { limit: 30, sortBy: { column: 'name', order: 'asc' } })
  const stored = (files ?? []).filter(file => file.name && !file.name.startsWith('.')).map(file => bucket.getPublicUrl(`${storeId}/${product.id}/${file.name}`).data.publicUrl)
  return { ...product, images: [...new Set([...product.images, ...stored])] }
}

async function loadShop(storeId: string): Promise<ShopData> {
  if (!STORE_ID.test(storeId)) throw new Error('Lien boutique invalide.')
  const logos = supabase.storage.from('store-logos')
  const [shop, identity, landing, rates, promotions] = await Promise.all([
    supabase.rpc('get_public_storefront', { p_store_id: storeId }),
    supabase.rpc('get_public_store_identity', { p_store_id: storeId }),
    logos.list(`${storeId}/landing`, { limit: 8, sortBy: { column: 'name', order: 'asc' } }),
    supabase.from('store_shipping_rates').select('wilaya_code,wilaya_name,delivery_price').eq('store_id', storeId).eq('is_active', true).order('wilaya_code'),
    supabase.rpc('get_public_promotions', { p_store_id: storeId }),
  ])
  if (shop.error) throw new Error('Impossible de charger la boutique.')
  if (!shop.data?.store) throw new Error('Cette boutique est introuvable ou indisponible.')
  const files = (landing.data ?? []).filter(file => file.name && !file.name.startsWith('.'))
  return {
    store: shop.data.store as ShopStore,
    products: ((shop.data.products ?? []) as Product[]).filter(product => product.variants.length > 0).map(product => withPromotion({ ...product, images: product.image_url ? [product.image_url] : [] }, (promotions.data ?? []) as Promotion[])),
    identity: (identity.data ?? {}) as ShopIdentity,
    photos: Object.fromEntries(files.map(file => [file.name.replace(/\.[^.]+$/, ''), `${logos.getPublicUrl(`${storeId}/landing/${file.name}`).data.publicUrl}?v=${encodeURIComponent(file.updated_at || file.created_at || '')}`])),
    rates: (rates.data ?? []) as ShippingRate[],
    promotionsReady: !promotions.error,
  }
}

export function useShopData(storeId: string) {
  const [data, setData] = useState<ShopData | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    loadShop(storeId).then(async shop => {
      if (!alive) return
      setData(shop)
      // Extra gallery photos arrive once the page is already usable.
      const products = await Promise.all(shop.products.map(product => withGallery(storeId, product).catch(() => product)))
      if (alive) setData({ ...shop, products })
    }).catch((reason: unknown) => { if (alive) setError(reason instanceof Error ? reason.message : 'Impossible de charger la boutique.') })
    return () => { alive = false }
  }, [storeId, attempt])
  return { data, error, retry: () => { setError(''); setAttempt(current => current + 1) } }
}
