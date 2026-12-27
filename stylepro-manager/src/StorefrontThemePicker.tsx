import { useEffect, useState } from 'react'
import { Check, ExternalLink } from 'lucide-react'
import { supabase } from './lib/supabase'
import { DEFAULT_STOREFRONT_THEME, STOREFRONT_THEMES, findStorefrontTheme, loadThemeFonts } from './storefrontThemes'
import type { StorefrontThemeId } from './storefrontThemes'
import './storefront-themes.css'
import './storefront-theme-picker.css'

type TauriWindow = Window & { __TAURI_INTERNALS__?: { invoke?: (command: string, args?: Record<string, string>) => Promise<unknown> } }

async function readSettings(storeId: string): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from('store_settings').select('settings').eq('store_id', storeId).maybeSingle()
  if (error) throw error
  return data?.settings && typeof data.settings === 'object' ? data.settings as Record<string, unknown> : {}
}

export default function StorefrontThemePicker({ storeId, storeName, canEdit }: { storeId: string; storeName: string; canEdit: boolean }) {
  const [current, setCurrent] = useState<StorefrontThemeId | null>(null)
  const [saving, setSaving] = useState<StorefrontThemeId | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    loadThemeFonts(STOREFRONT_THEMES)
    if (!storeId) return
    readSettings(storeId)
      .then(settings => { if (active) setCurrent((findStorefrontTheme(settings.landing_theme) ?? DEFAULT_STOREFRONT_THEME).id) })
      .catch(() => { if (active) setError('Impossible de charger le thème actuel. Vérifiez votre connexion puis rouvrez les paramètres.') })
    return () => { active = false }
  }, [storeId])

  async function choose(id: StorefrontThemeId, name: string) {
    setSaving(id); setError(''); setNotice('')
    try {
      // Read again just before writing: the same row also holds the access settings.
      const settings = { ...await readSettings(storeId), landing_theme: id }
      const { error: saveError } = await supabase.from('store_settings').upsert({ store_id: storeId, settings }, { onConflict: 'store_id' })
      if (saveError) throw saveError
      setCurrent(id)
      const { data: identity } = await supabase.rpc('get_public_store_identity', { p_store_id: storeId })
      if ((identity as { landing_theme?: string } | null)?.landing_theme === id) setNotice(`Le thème ${name} est en ligne sur votre boutique.`)
      else setError(`Le thème ${name} est enregistré, mais vos clients ne le voient pas encore : la mise à jour de la base de données « public_landing_theme » doit être appliquée.`)
    } catch (cause) {
      setError((cause as { message?: string } | null)?.message || 'Enregistrement du thème impossible.')
    } finally { setSaving(null) }
  }

  return (
    <div className="theme-picker">
      <div className="theme-picker-heading">
        <strong>Thème de la landing page</strong>
        <small>Le thème change les couleurs, les polices et la mise en page de votre boutique en ligne. Vos articles et vos photos restent les mêmes.</small>
      </div>
      <div className="theme-picker-grid">
        {STOREFRONT_THEMES.map(theme => {
          const path = `/shop/${encodeURIComponent(storeId)}?theme=${theme.id}`
          return <div className={`theme-card${current === theme.id ? ' is-current' : ''}`} key={theme.id}>
            <div className={`theme-sample is-${theme.hero}`} data-shop-theme={theme.id} aria-hidden="true">
              <div className="theme-sample-copy"><b>{theme.copy.fr.title ?? storeName}</b><i /></div>
              <div className="theme-sample-photos"><span /><span /><span /></div>
            </div>
            <strong>{theme.name}</strong>
            <small>{theme.description}</small>
            <div className="theme-card-actions">
              {current === theme.id
                ? <span className="theme-card-current"><Check size={16} /> Thème actuel</span>
                : canEdit && <button type="button" className="primary-button" disabled={!!saving || !current} onClick={() => void choose(theme.id, theme.name)}>{saving === theme.id ? 'Enregistrement…' : 'Utiliser'}</button>}
              <a className="secondary-button" href={path} target="_blank" rel="noopener noreferrer" aria-label={`Aperçu du thème ${theme.name}`} onClick={event => {
                const invoke = (window as TauriWindow).__TAURI_INTERNALS__?.invoke
                if (!invoke) return
                event.preventDefault()
                void invoke('open_external_url', { url: `https://stylepro-manager.vercel.app${path}` }).catch(() => setError('Impossible d’ouvrir l’aperçu dans le navigateur.'))
              }}><ExternalLink size={15} /> Aperçu</a>
            </div>
          </div>
        })}
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="success-message" role="status">{notice}</p>}
    </div>
  )
}
