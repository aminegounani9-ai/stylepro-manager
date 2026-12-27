import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { parseLoyalty, readStoreSettings } from './lib/storeSettings'

/** Points of every customer, or value 0 when the store has not turned the loyalty programme on. */
export function useLoyalty(storeId: string, active: boolean) {
  const [state, setState] = useState<{ storeId: string; value: number; points: Record<string, number> }>({ storeId: '', value: 0, points: {} })
  const reload = useCallback(async () => {
    if (!storeId || !navigator.onLine) return
    try {
      const loyalty = parseLoyalty(await readStoreSettings(storeId))
      if (!loyalty.enabled) { setState({ storeId, value: 0, points: {} }); return }
      const { data, error } = await supabase.rpc('get_loyalty_balances', { p_store_id: storeId })
      if (error) throw error
      const rows = (data ?? []) as { customer_id: string; earned: number; used: number }[]
      setState({ storeId, value: loyalty.point_value, points: Object.fromEntries(rows.map(row => [row.customer_id, Math.max(0, Number(row.earned) - Number(row.used))])) })
    } catch (cause) {
      // Loyalty is a bonus: the till must keep selling without it.
      console.warn('Points de fidélité indisponibles.', cause)
      setState({ storeId, value: 0, points: {} })
    }
  }, [storeId])
  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => { void reload() }, 0)
    return () => window.clearTimeout(timer)
  }, [active, reload])
  const current = state.storeId === storeId ? state : { value: 0, points: {} as Record<string, number> }
  return { value: current.value, points: current.points, reload }
}
