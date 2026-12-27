import { supabase } from './supabase'

export type CarrierId = 'own' | 'yalidine' | 'zrexpress' | 'noest' | 'other'
type Carrier = { name: string; online: boolean; fields: { key: string; label: string }[] }

export const CARRIERS: Record<CarrierId, Carrier> = {
  own: { name: 'Livreur de la boutique', online: false, fields: [] },
  yalidine: { name: 'Yalidine', online: true, fields: [{ key: 'apiId', label: 'API ID' }, { key: 'apiToken', label: 'API Token' }] },
  zrexpress: { name: 'ZR Express', online: true, fields: [{ key: 'apiKey', label: 'Clé API (X-Api-Key)' }, { key: 'tenant', label: 'Identifiant (X-Tenant)' }] },
  noest: { name: 'Noest', online: true, fields: [{ key: 'apiToken', label: 'API Token' }, { key: 'userGuid', label: 'User GUID' }] },
  other: { name: 'Autre transporteur', online: false, fields: [] },
}

type CarrierRequest = { store_id: string } & (
  | { action: 'create'; delivery_id: string; commune: string }
  | { action: 'sync' }
  | { action: 'test'; carrier: CarrierId })
type CarrierAnswer = { tracking_number?: string; updated?: number; errors?: string[]; error?: string }

/** Carrier keys stay on the server: every exchange goes through the carrier-shipments function. */
export async function callCarrier(body: CarrierRequest): Promise<CarrierAnswer> {
  const { data, error } = await supabase.functions.invoke<CarrierAnswer>('carrier-shipments', { body })
  if (error) {
    const response = (error as { context?: unknown }).context
    if (response instanceof Response) {
      if (response.status === 404) throw new Error('La fonction serveur « carrier-shipments » n’est pas encore installée dans Supabase.')
      const answer = await response.json().catch(() => null) as CarrierAnswer | null
      if (answer?.error) throw new Error(answer.error)
    }
    throw new Error('Le service des transporteurs ne répond pas.')
  }
  return data ?? {}
}
