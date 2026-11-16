import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, MapPinned, RefreshCw, Save, Truck } from 'lucide-react'
import { supabase } from './lib/supabase'
import './store-shipping-rates.css'

type Rate = {
  store_id: string
  wilaya_code: string
  wilaya_name: string
  delivery_price: number
  is_active: boolean
}

type Props = { storeId: string; canEdit: boolean; currency?: string }

export default function StoreShippingRates({ storeId, canEdit, currency = 'DZD' }: Props) {
  const [rates, setRates] = useState<Rate[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(false)

  const load = useCallback(async () => {
    if (!storeId) { setRates([]); setLoading(false); return }
    setLoading(true); setError('')
    const { data, error: loadError } = await supabase
      .from('store_shipping_rates')
      .select('store_id,wilaya_code,wilaya_name,delivery_price,is_active')
      .eq('store_id', storeId)
      .order('wilaya_code')
    if (loadError) setError(loadError.message)
    else {
      const rows = (data ?? []) as Rate[]
      setRates(rows)
      setDraft(Object.fromEntries(rows.map(row => [row.wilaya_code, String(row.delivery_price)])))
    }
    setLoading(false)
  }, [storeId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- Load settings from Supabase when the selected store changes.
  useEffect(() => { void load() }, [load])

  const filtered = useMemo(() => rates.filter(rate =>
    (rate.wilaya_code + ' ' + rate.wilaya_name).toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr'))
  ), [rates, search])

  async function saveAll() {
    if (!canEdit || !storeId) return
    const changed = rates.filter(rate => {
      const value = Number(draft[rate.wilaya_code])
      return Number.isFinite(value) && value >= 0 && value !== Number(rate.delivery_price)
    })
    if (Object.values(draft).some(value => value.trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) {
      setError('Saisissez un tarif valide (0 ou plus) pour chaque wilaya.')
      return
    }
    if (!changed.length) { setNotice('Aucune modification à enregistrer.'); return }
    setSaving(true); setError(''); setNotice('')
    const { error: saveError } = await supabase.from('store_shipping_rates').upsert(
      changed.map(rate => ({
        store_id: storeId,
        wilaya_code: rate.wilaya_code,
        wilaya_name: rate.wilaya_name,
        delivery_price: Number(draft[rate.wilaya_code]),
        is_active: rate.is_active,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: 'store_id,wilaya_code' },
    )
    if (saveError) setError(saveError.message)
    else { setNotice('Tarifs de livraison enregistrés et synchronisés pour cette boutique.'); await load() }
    setSaving(false)
  }

  const configured = rates.filter(rate => Number(rate.delivery_price) > 0).length

  return (
    <section className="panel store-shipping-rates">
      <div className="panel-heading">
        <div className="panel-title"><Truck size={22}/><div><h2>Tarifs de livraison par wilaya</h2><p>Tableau central de la boutique · Les tarifs sont partagés avec les modules de livraison.</p></div></div>
        <button type="button" className="secondary-button" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/> Actualiser</button>
      </div>
      <div className="shipping-rates-summary">
        <div><span>Wilayas configurées</span><strong>{configured} / 58</strong></div>
        <div><span>Tarif en devise boutique</span><strong>{currency}</strong></div>
        <div><span>Accès</span><strong>{canEdit ? 'Modification Manager' : 'Consultation'}</strong></div>
      </div>
      <button type="button" className="shipping-rates-toggle" onClick={() => setExpanded(value => !value)} aria-expanded={expanded}>
        <span><MapPinned size={17}/>{expanded ? 'Masquer la liste des wilayas' : 'Afficher les tarifs des 58 wilayas'}<small>{configured} tarifs renseignés sur 58</small></span>
        {expanded ? <ChevronUp size={19}/> : <ChevronDown size={19}/>}
      </button>
      {expanded && <div className="shipping-rates-toolbar">
        <label><MapPinned size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher une wilaya ou un code…"/></label>
        <span>{filtered.length} / 58 wilayas</span>
      </div>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="success-message" role="status">{notice}</p>}
      {loading ? <div className="shipping-rates-empty">Chargement des tarifs…</div> : rates.length !== 58 ? (
        <div className="shipping-rates-empty">Le tableau n’est pas complet ({rates.length}/58). Vérifiez que la migration des tarifs a été appliquée dans Supabase.</div>
      ) : (
        <>
          {expanded && <div className="shipping-rates-table-wrap"><table className="shipping-rates-table">
            <thead><tr><th>Code</th><th>Wilaya</th><th>Tarif de livraison</th><th>Statut</th></tr></thead>
            <tbody>{filtered.map(rate => <tr key={rate.wilaya_code}>
              <td><span className="shipping-wilaya-code">{rate.wilaya_code}</span></td>
              <td><strong>{rate.wilaya_name}</strong></td>
              <td><label className="shipping-rate-input"><input type="number" min="0" step="0.01" value={draft[rate.wilaya_code] ?? ''} disabled={!canEdit} onChange={event => setDraft(current => ({ ...current, [rate.wilaya_code]: event.target.value }))}/><span>{currency}</span></label></td>
              <td><span className={Number(draft[rate.wilaya_code] || 0) > 0 ? 'shipping-rate-status configured' : 'shipping-rate-status'}>{Number(draft[rate.wilaya_code] || 0) > 0 ? 'Configuré' : 'À définir'}</span></td>
            </tr>)}</tbody>
          </table></div>}
          {expanded && canEdit && <div className="shipping-rates-actions"><span>Les tarifs non renseignés restent à 0 jusqu’à votre configuration.</span><button type="button" className="primary-button" onClick={() => void saveAll()} disabled={saving || loading}><Save size={16}/>{saving ? 'Enregistrement…' : 'Enregistrer les tarifs'}</button></div>}
        </>
      )}
    </section>
  )
}
