declare const process: { env: Record<string, string | undefined> }

type CronRequest = { method?: string; headers: Record<string, string | string[] | undefined> }
type CronResponse = { status: (code: number) => CronResponse; json: (body: unknown) => void }

export default async function handler(req: CronRequest, res: CronResponse) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' })
  const expected = process.env.CRON_SECRET
  const authorization = req.headers.authorization
  if (!expected || authorization !== 'Bearer ' + expected) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' })
  }
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!supabaseUrl || !publishableKey) {
    return res.status(500).json({ ok: false, error: 'Supabase environment is not configured' })
  }
  try {
    // A real PostgREST SELECT against a tiny dedicated table; an empty RPC is not enough evidence of DB activity.
    const response = await fetch(supabaseUrl.replace(/\/$/, '') + '/rest/v1/owner_keepalive_probe?select=id&limit=1', {
      method: 'GET',
      headers: {
        apikey: publishableKey,
        Authorization: 'Bearer ' + publishableKey,
        'Cache-Control': 'no-store',
      },
      cache: 'no-store',
    })
    if (!response.ok) {
      const detail = await response.text()
      return res.status(502).json({ ok: false, status: response.status, detail: detail.slice(0, 500) })
    }
    const rows = await response.json() as Array<{ id: number }>
    if (!rows.some(row => row.id === 1)) {
      return res.status(502).json({ ok: false, error: 'Keep-alive probe row is missing' })
    }
    return res.status(200).json({ ok: true, checkedAt: new Date().toISOString(), databaseQuery: 'SELECT owner_keepalive_probe' })
  } catch (error) {
    return res.status(502).json({ ok: false, error: error instanceof Error ? error.message : 'Ping failed' })
  }
}
