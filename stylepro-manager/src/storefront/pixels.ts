type ShopEvent = 'ViewContent' | 'AddToCart' | 'Purchase'
type Details = { ids: string[]; value: number; currency: string; order?: string }
type Queue = ((...args: unknown[]) => void) & { queue: unknown[]; callMethod?: (...args: unknown[]) => void; push?: unknown; loaded?: boolean; version?: string }
type TikTok = unknown[] & { _i: Record<string, unknown>; _t: Record<string, number>; _o: Record<string, unknown>; [method: string]: unknown }
type PixelWindow = Window & { fbq?: Queue; _fbq?: Queue; ttq?: TikTok; TiktokAnalyticsObject?: string }

const page = window as PixelWindow
const loaded = { meta: '', tiktok: '' }

function addScript(src: string) {
  const script = document.createElement('script')
  script.async = true
  script.src = src
  document.head.append(script)
}

/** Loads the shop owner's advertising pixels. Both libraries expect a queue that they empty once downloaded. */
export function loadPixels(metaId: string, tiktokId: string) {
  if (/^\d{8,20}$/.test(metaId) && !loaded.meta) {
    loaded.meta = metaId
    const fbq = ((...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args) }) as Queue
    Object.assign(fbq, { queue: [], push: fbq, loaded: true, version: '2.0' })
    page.fbq = fbq
    page._fbq = fbq
    addScript('https://connect.facebook.net/en_US/fbevents.js')
    fbq('init', metaId)
    fbq('track', 'PageView')
  }
  if (/^[A-Z0-9]{10,30}$/.test(tiktokId) && !loaded.tiktok) {
    loaded.tiktok = tiktokId
    const url = 'https://analytics.tiktok.com/i18n/pixel/events.js'
    const ttq = Object.assign([] as unknown[], { _i: { [tiktokId]: Object.assign([], { _u: url }) }, _t: { [tiktokId]: Date.now() }, _o: { [tiktokId]: {} } }) as unknown as TikTok
    for (const method of ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie']) ttq[method] = (...args: unknown[]) => { ttq.push([method, ...args]) }
    page.TiktokAnalyticsObject = 'ttq'
    page.ttq = ttq
    addScript(`${url}?sdkid=${tiktokId}&lib=ttq`)
    ;(ttq.page as () => void)()
  }
}

/** Never sends the customer's name, phone or address: only the articles and the amount. */
export function trackShop(event: ShopEvent, { ids, value, currency, order }: Details) {
  if (loaded.meta) page.fbq?.('track', event, { content_ids: ids, content_type: 'product_group', value, currency }, order ? { eventID: `order-${order}` } : {})
  if (loaded.tiktok) (page.ttq?.track as ((...args: unknown[]) => void) | undefined)?.(event === 'Purchase' ? 'CompletePayment' : event, { contents: ids.map(id => ({ content_id: id, content_type: 'product_group' })), value, currency }, order ? { event_id: `order-${order}` } : {})
}
