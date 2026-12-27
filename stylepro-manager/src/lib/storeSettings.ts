import { supabase } from './supabase'

export type LoyaltySettings = { enabled: boolean; dzd_per_point: number; point_value: number; start_date: string }

export async function readStoreSettings(storeId: string): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from('store_settings').select('settings').eq('store_id', storeId).maybeSingle()
  if (error) throw error
  return data?.settings && typeof data.settings === 'object' ? data.settings as Record<string, unknown> : {}
}

/** Merges with what is stored so that one settings block never erases another. */
export async function saveStoreSettings(storeId: string, changes: Record<string, unknown>) {
  const settings = { ...await readStoreSettings(storeId), ...changes }
  const { error } = await supabase.from('store_settings').upsert({ store_id: storeId, settings }, { onConflict: 'store_id' })
  if (error) throw error
}

export function parseLoyalty(settings: Record<string, unknown>): LoyaltySettings {
  const saved = (settings.loyalty ?? {}) as Partial<LoyaltySettings>
  return {
    enabled: saved.enabled === true,
    dzd_per_point: Number(saved.dzd_per_point) || 100,
    point_value: Number(saved.point_value) || 1,
    start_date: saved.start_date || new Date().toISOString().slice(0, 10),
  }
}
