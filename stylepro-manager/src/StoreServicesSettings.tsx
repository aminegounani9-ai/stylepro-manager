import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { Gift, Megaphone, Truck } from 'lucide-react'
import { supabase } from './lib/supabase'
import { CARRIERS, callCarrier } from './lib/carriers'
import type { CarrierId } from './lib/carriers'
import { featureError, isMissingFeature } from './lib/featureErrors'
import { parseLoyalty, readStoreSettings, saveStoreSettings } from './lib/storeSettings'
import { uiText } from './i18n/translate'
import { useFeatureData } from './useFeatureData'
import './feature-panels.css'

type Account = { carrier: CarrierId; from_wilaya_code: string | null }
type Rate = { wilaya_code: string; wilaya_name: string }
type Props = { storeId: string; currency: string }

const ONLINE = (Object.keys(CARRIERS) as CarrierId[]).filter(carrier => CARRIERS[carrier].online)
const START = { loyalty: parseLoyalty({}), meta: '', tiktok: '', accounts: null as Account[] | null, rates: [] as Rate[] }

/** Administrator settings of the services around the store: loyalty, advertising pixels and carriers. */
export default function StoreServicesSettings({ storeId, currency }: Props) {
  const load = useCallback(async () => {
    const [settings, accounts, rates] = await Promise.all([
      readStoreSettings(storeId), supabase.rpc('list_carrier_accounts', { p_store_id: storeId }),
      supabase.from('store_shipping_rates').select('wilaya_code,wilaya_name').eq('store_id', storeId).order('wilaya_code'),
    ])
    if (accounts.error && !isMissingFeature(accounts.error)) throw accounts.error
    if (rates.error) throw rates.error
    return {
      loyalty: parseLoyalty(settings), meta: String(settings.meta_pixel_id ?? ''), tiktok: String(settings.tiktok_pixel_id ?? ''),
      accounts: accounts.error ? null : (accounts.data ?? []) as Account[], rates: (rates.data ?? []) as Rate[],
    }
  }, [storeId])
  const { data, loading, error, setError, reload } = useFeatureData(load, START)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [carrier, setCarrier] = useState<CarrierId>('yalidine')

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setError(''); setNotice('')
    try { await action(); await reload(); setNotice(done) }
    catch (cause) { setError(featureError(cause, 'Enregistrement impossible.')) }
    finally { setBusy(false) }
  }
  function saveLoyalty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const loyalty = { enabled: form.get('enabled') === 'on', dzd_per_point: Number(form.get('spend')), point_value: Number(form.get('value')), start_date: String(form.get('start')) }
    if (!(loyalty.dzd_per_point > 0) || !(loyalty.point_value > 0)) { setError('Les montants doivent être supérieurs à zéro.'); return }
    if (loyalty.point_value >= loyalty.dzd_per_point) { setError('Un point doit valoir moins que la somme à dépenser pour le gagner.'); return }
    void run(() => saveStoreSettings(storeId, { loyalty }), 'Programme de fidélité enregistré.')
  }
  function savePixels(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const meta = String(form.get('meta')).trim()
    const tiktok = String(form.get('tiktok')).trim().toUpperCase()
    if ((meta && !/^\d{8,20}$/.test(meta)) || (tiktok && !/^[A-Z0-9]{10,30}$/.test(tiktok))) { setError('Collez seulement l’identifiant du pixel, sans le code autour.'); return }
    void run(() => saveStoreSettings(storeId, { meta_pixel_id: meta || null, tiktok_pixel_id: tiktok || null }), 'Pixels enregistrés.')
  }
  function saveCarrier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const element = event.currentTarget
    const form = new FormData(element)
    const credentials = Object.fromEntries(CARRIERS[carrier].fields.map(field => [field.key, String(form.get(field.key)).trim()]))
    void run(async () => {
      const { error: saveError } = await supabase.rpc('save_carrier_account', { p_store_id: storeId, p_carrier: carrier, p_credentials: credentials, p_from_wilaya_code: form.get('from') || null })
      if (saveError) throw saveError
      element.reset()
    }, 'Clés enregistrées. Vous pouvez tester la connexion.')
  }
  const remove = (name: CarrierId) => {
    if (!window.confirm(uiText(`Déconnecter ${CARRIERS[name].name} ?`))) return
    void run(async () => {
      const { error: removeError } = await supabase.rpc('save_carrier_account', { p_store_id: storeId, p_carrier: name, p_credentials: null, p_from_wilaya_code: null })
      if (removeError) throw removeError
    }, 'Transporteur déconnecté.')
  }
  // The forms are filled once, when the saved values arrive.
  const formKey = `${storeId}:${loading && data === START}`

  return <section id="settings-services" className="panel fp">
    {error && <p className="fp-note is-bad" role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}

    <div className="panel-title"><Gift size={21} /><div><h2>Points de fidélité</h2><p>Vos clients gagnent des points à chaque achat payé et les utilisent à la caisse.</p></div></div>
    <form key={`loyalty:${formKey}`} className="fp-form" onSubmit={saveLoyalty}>
      <label className="fp-check"><input type="checkbox" name="enabled" defaultChecked={data.loyalty.enabled} /><span><strong>Activer le programme de fidélité</strong></span></label>
      <label className="field">Dépense pour gagner 1 point ({currency})<input name="spend" type="number" min="1" step="1" required defaultValue={data.loyalty.dzd_per_point} /></label>
      <label className="field">Valeur de 1 point ({currency})<input name="value" type="number" min="0.01" step="0.01" required defaultValue={data.loyalty.point_value} /></label>
      <label className="field">Compter les achats à partir du<input name="start" type="date" required defaultValue={data.loyalty.start_date} /></label>
      <div className="fp-actions"><button className="primary-button" disabled={busy || loading}>Enregistrer</button></div>
    </form>

    <div className="panel-title"><Megaphone size={21} /><div><h2>Pixels publicitaires</h2><p>Mesurez les ventes de vos publicités Facebook, Instagram et TikTok sur la boutique en ligne.</p></div></div>
    <form key={`pixels:${formKey}`} className="fp-form" onSubmit={savePixels}>
      <label className="field">Identifiant du pixel Meta<input name="meta" inputMode="numeric" defaultValue={data.meta} placeholder="Ex. 1234567890123456" autoComplete="off" /></label>
      <label className="field">Identifiant du pixel TikTok<input name="tiktok" defaultValue={data.tiktok} placeholder="Ex. C4A1B2C3D4E5F6G7H8I9" autoComplete="off" /></label>
      <div className="fp-actions"><button className="primary-button" disabled={busy || loading}>Enregistrer</button></div>
    </form>

    <div className="panel-title"><Truck size={21} /><div><h2>Transporteurs</h2><p>Créez vos colis depuis Livraisons, sans ressaisir l’adresse. Les clés sont gardées sur le serveur et ne s’affichent plus après l’enregistrement.</p></div></div>
    {!loading && data.accounts === null ? <p className="fp-note">{featureError({ code: 'PGRST202' }, '')}</p> : <>
      {(data.accounts ?? []).length > 0 && <div className="fp-lines">{data.accounts!.map(account => <div key={account.carrier}>
        <span><strong>{CARRIERS[account.carrier].name}</strong> <span className="fp-tag is-ok">Clés enregistrées</span></span>
        <span className="fp-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(() => callCarrier({ action: 'test', store_id: storeId, carrier: account.carrier }), `Connexion réussie avec ${CARRIERS[account.carrier].name}.`)}>Tester</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => remove(account.carrier)}>Déconnecter</button>
        </span>
      </div>)}</div>}
      <form className="fp-form" onSubmit={saveCarrier} autoComplete="off">
        <label className="field">Transporteur<select value={carrier} onChange={event => setCarrier(event.target.value as CarrierId)}>{ONLINE.map(key => <option key={key} value={key}>{CARRIERS[key].name}</option>)}</select></label>
        {CARRIERS[carrier].fields.map(field => <label className="field" key={`${carrier}:${field.key}`}>{field.label}<input name={field.key} type="password" required autoComplete="new-password" /></label>)}
        <label className="field">Wilaya d’expédition<select name="from" required={carrier === 'yalidine'} defaultValue=""><option value="">Choisir une wilaya</option>{data.rates.map(rate => <option key={rate.wilaya_code} value={rate.wilaya_code}>{rate.wilaya_code} {rate.wilaya_name}</option>)}</select></label>
        <div className="fp-actions"><button className="primary-button" disabled={busy || loading}>Enregistrer les clés</button></div>
      </form>
    </>}
  </section>
}
