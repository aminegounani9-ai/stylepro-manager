import type { PostgrestError } from '@supabase/supabase-js'

const PAGE = 1000

/**
 * Reads every row of a query. Supabase stops at 1000 rows per request without saying so, which would
 * silently falsify a sum. The query must have a stable order (a unique column).
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: PostgrestError | null }>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    const batch = (data ?? []) as T[]
    rows.push(...batch)
    if (batch.length < PAGE) return rows
  }
}

/** For callers that fall back to the offline cache on an error instead of stopping. */
export const settled = <T>(rows: Promise<T[]>): Promise<{ data: T[] | null; error: { message: string } | null }> =>
  rows.then(data => ({ data, error: null }), (error: { message: string }) => ({ data: null, error }))
