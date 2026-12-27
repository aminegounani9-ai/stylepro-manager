import { supabase } from './supabase'

/** The open till of the signed-in cashier: required whenever cash enters or leaves the drawer. */
export async function openCashSession(storeId: string, userId: string) {
  const { data, error } = await supabase.from('cash_register_sessions').select('id')
    .eq('store_id', storeId).eq('cashier_id', userId).eq('status', 'open').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Ouvrez votre caisse avant d’enregistrer un mouvement d’espèces.')
  return data.id as string
}
