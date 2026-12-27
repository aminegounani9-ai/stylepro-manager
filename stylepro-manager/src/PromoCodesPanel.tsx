import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { TicketPercent, Trash2 } from 'lucide-react'
import { supabase } from './lib/supabase'
import { featureError } from './lib/featureErrors'
import { uiText } from './i18n/translate'
import { useFeatureData } from './useFeatureData'
import './feature-panels.css'

type PromoCode = { id: string; code: string; discount_type: 'percent' | 'amount'; discount_value: number; min_total: number; expires_at: string | null; max_uses: number | null; used_count: number; is_active: boolean }
type Props = { storeId: string; currency: string; canEdit: boolean }

const EMPTY = { code: '', type: 'percent', value: '', min: '', expires: '', max: '' }

export default function PromoCodesPanel({ storeId, currency, canEdit }: Props) {
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('store_promo_codes').select('id,code,discount_type,discount_value,min_total,expires_at,max_uses,used_count,is_active').eq('store_id', storeId).order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as PromoCode[]
  }, [storeId])
  const { data: codes, loading, missing, error, setError, reload } = useFeatureData(load, [] as PromoCode[])
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const money = (value: number) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`
  const edit = (changes: Partial<typeof EMPTY>) => setForm(current => ({ ...current, ...changes }))

  async function run(action: PromiseLike<{ error: { message: string; code?: string } | null }>, done: string) {
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await action
    if (failure) setError(failure.code === '23505' ? 'Ce code existe déjà.' : featureError(failure, 'Enregistrement impossible.'))
    else { setNotice(done); await reload() }
    setBusy(false)
    return !failure
  }
  async function create(event: FormEvent) {
    event.preventDefault()
    const code = form.code.trim().toUpperCase()
    const value = Number(form.value)
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) { setError('Le code doit contenir de 3 à 30 lettres sans accent ou chiffres, sans espace.'); return }
    if (!(value > 0) || (form.type === 'percent' && value > 100)) { setError('La réduction doit être positive, et 100 % au maximum.'); return }
    const saved = await run(supabase.from('store_promo_codes').insert({
      store_id: storeId, code, discount_type: form.type, discount_value: value, min_total: Number(form.min || 0),
      expires_at: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null, max_uses: form.max ? Number(form.max) : null,
    }), 'Code promo créé.')
    if (saved) setForm(EMPTY)
  }
  const expired = (code: PromoCode) => Boolean(code.expires_at) && new Date(code.expires_at!) < new Date()
  const used = (code: PromoCode) => code.max_uses !== null && code.used_count >= code.max_uses

  return <section className="panel fp">
    <div className="panel-title"><TicketPercent size={22} /><div><h2>Codes promo de la boutique en ligne</h2><p>Le client écrit le code dans son panier. Les promotions actives s’affichent toutes seules sur la page.</p></div></div>
    {error && <p className={missing ? 'fp-note' : 'fp-note is-bad'} role="alert">{error}</p>}
    {notice && <p className="fp-note is-ok" role="status">{notice}</p>}
    {!missing && <>
      {canEdit && <form className="fp-form" onSubmit={event => void create(event)}>
        <label className="field">Code<input required value={form.code} onChange={event => edit({ code: event.target.value.toUpperCase() })} placeholder="Ex. AID10" maxLength={30} autoCapitalize="characters" /></label>
        <label className="field">Type de réduction<select value={form.type} onChange={event => edit({ type: event.target.value })}><option value="percent">Pourcentage</option><option value="amount">Montant fixe</option></select></label>
        <label className="field">Réduction<input required type="number" min="0.01" step="0.01" inputMode="decimal" value={form.value} onChange={event => edit({ value: event.target.value })} /></label>
        <label className="field">Panier minimum<input type="number" min="0" step="1" inputMode="numeric" value={form.min} placeholder="0" onChange={event => edit({ min: event.target.value })} /></label>
        <label className="field">Valable jusqu’au<input type="date" value={form.expires} onChange={event => edit({ expires: event.target.value })} /></label>
        <label className="field">Nombre maximum d’utilisations<input type="number" min="1" step="1" inputMode="numeric" value={form.max} placeholder="Illimité" onChange={event => edit({ max: event.target.value })} /></label>
        <div className="fp-actions"><button className="primary-button" disabled={busy}>{busy ? 'Enregistrement…' : 'Créer le code'}</button></div>
      </form>}
      {codes.length ? <div className="table-wrap"><table>
        <thead><tr><th>Code</th><th>Réduction</th><th>Panier minimum</th><th>Valable jusqu’au</th><th>Utilisations</th><th>Statut</th>{canEdit && <th>Actions</th>}</tr></thead>
        <tbody>{codes.map(code => <tr key={code.id}>
          <td><strong>{code.code}</strong></td>
          <td>{code.discount_type === 'percent' ? `${code.discount_value} %` : money(Number(code.discount_value))}</td>
          <td>{Number(code.min_total) ? money(Number(code.min_total)) : '—'}</td>
          <td>{code.expires_at ? new Date(code.expires_at).toLocaleDateString('fr-DZ') : '—'}</td>
          <td>{code.used_count}{code.max_uses !== null && ` / ${code.max_uses}`}</td>
          <td>{!code.is_active ? <span className="fp-tag">Désactivé</span> : expired(code) ? <span className="fp-tag is-bad">Expiré</span> : used(code) ? <span className="fp-tag is-warn">Épuisé</span> : <span className="fp-tag is-ok">Actif</span>}</td>
          {canEdit && <td><div className="fp-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(supabase.from('store_promo_codes').update({ is_active: !code.is_active }).eq('id', code.id), 'Code promo modifié.')}>{code.is_active ? 'Désactiver' : 'Activer'}</button>
            <button type="button" className="icon-button" aria-label="Supprimer ce code" disabled={busy} onClick={() => { if (window.confirm(uiText(`Supprimer le code ${code.code} ?`))) void run(supabase.from('store_promo_codes').delete().eq('id', code.id), 'Code promo supprimé.') }}><Trash2 size={15} /></button>
          </div></td>}
        </tr>)}</tbody>
      </table></div> : !loading && <div className="empty-state"><TicketPercent size={28} /><p>Aucun code promo.</p></div>}
    </>}
  </section>
}
