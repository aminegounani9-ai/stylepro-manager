import { useCallback, useEffect, useState } from 'react'
import { ImagePlus, MapPin, MessageCircle, Phone, Save, Trash2, Upload } from 'lucide-react'
import { supabase } from './lib/supabase'
import './store-print-settings.css'
import StoreShippingRates from './StoreShippingRates'

type PrintProfile = {
  store_id: string
  logo_path: string | null
  logo_url: string | null
  phone: string | null
  address: string | null
  whatsapp: string | null
}

const emptyProfile = (storeId: string): PrintProfile => ({
  store_id: storeId, logo_path: null, logo_url: null, phone: '', address: '', whatsapp: '',
})

const cacheKey = (storeId: string) => `stylepro-store-print-profile:${storeId}`

export default function StorePrintSettings({
  storeId, storeName, canEdit,
}: { storeId: string; storeName: string; canEdit: boolean }) {
  const [profile, setProfile] = useState<PrintProfile>(() => emptyProfile(storeId))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [landingPhotos, setLandingPhotos] = useState<Record<string, string>>({})
  const [photoUploading, setPhotoUploading] = useState<string | null>(null)
  const photoSlots = [{ key: 'hero', label: 'Photo principale de la page d’accueil' }, { key: 'discovery-1', label: 'Photo collection 1' }, { key: 'discovery-2', label: 'Photo collection 2' }, { key: 'discovery-3', label: 'Photo collection 3' }, { key: 'story', label: 'Photo section éditoriale' }]

  const load = useCallback(async () => {
    if (!storeId) { setLoading(false); return }
    setLoading(true); setError('')
    const { data, error: loadError } = await supabase
      .from('store_print_profiles')
      .select('store_id,logo_path,logo_url,phone,address,whatsapp')
      .eq('store_id', storeId)
      .maybeSingle()
    if (loadError) {
      setError(loadError.message.includes('store_print_profiles')
        ? 'La configuration de la base de données doit être appliquée avant d’utiliser cette section.'
        : loadError.message)
    } else {
      const next = (data as PrintProfile | null) ?? emptyProfile(storeId)
      setProfile(next)
      localStorage.setItem(cacheKey(storeId), JSON.stringify(next))
    }
    const { data: photoFiles } = await supabase.storage.from('store-logos').list(`${storeId}/landing`, { limit: 12 })
    const photoMap: Record<string, string> = {}
    for (const file of photoFiles ?? []) {
      const key = file.name.replace(/\\.[^.]+$/, '')
      photoMap[key] = supabase.storage.from('store-logos').getPublicUrl(`${storeId}/landing/${file.name}`).data.publicUrl
    }
    setLandingPhotos(photoMap)
    setLoading(false)
  }, [storeId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- Load settings from Supabase when the selected store changes.
  useEffect(() => { void load() }, [load])

  function update<K extends keyof PrintProfile>(key: K, value: PrintProfile[K]) {
    setProfile(current => ({ ...current, [key]: value }))
  }

  async function uploadLogo(file?: File) {
    if (!file || !storeId) return
    setError(''); setNotice('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Formats acceptés : PNG, JPG ou WEBP.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Le logo doit faire 5 Mo maximum.')
      return
    }
    setUploading(true)
    try {
      const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${storeId}/logo.${extension}`
      const { error: uploadError } = await supabase.storage.from('store-logos').upload(path, file, {
        upsert: true, contentType: file.type, cacheControl: '3600',
      })
      if (uploadError) throw uploadError
      const { data } = supabase.storage.from('store-logos').getPublicUrl(path)
      setProfile(current => ({ ...current, logo_path: path, logo_url: data.publicUrl }))
      setNotice('Logo chargé. Cliquez sur Enregistrer pour confirmer.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chargement du logo impossible.')
    } finally { setUploading(false) }
  }

  async function removeLogo() {
    if (profile.logo_path) {
      const { error: removeError } = await supabase.storage.from('store-logos').remove([profile.logo_path])
      if (removeError) { setError(removeError.message); return }
    }
    setProfile(current => ({ ...current, logo_path: null, logo_url: null }))
    setNotice('Logo retiré. Cliquez sur Enregistrer pour confirmer.')
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!storeId || !canEdit) return
    setSaving(true); setError(''); setNotice('')
    try {
      const payload = {
        store_id: storeId,
        logo_path: profile.logo_path,
        logo_url: profile.logo_url,
        phone: profile.phone?.trim() || null,
        address: profile.address?.trim() || null,
        whatsapp: profile.whatsapp?.trim() || null,
        updated_at: new Date().toISOString(),
      }
      const { data, error: saveError } = await supabase
        .from('store_print_profiles')
        .upsert(payload, { onConflict: 'store_id' })
        .select('store_id,logo_path,logo_url,phone,address,whatsapp')
        .single()
      if (saveError) throw saveError
      const next = data as PrintProfile
      setProfile(next)
      localStorage.setItem(cacheKey(storeId), JSON.stringify(next))
      setNotice('Informations de la boutique enregistrées. Elles seront ajoutées aux documents imprimés.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.')
    } finally { setSaving(false) }
  }

  return (
    <section id="settings-store" className="panel store-print-settings">
      <div className="panel-title">
        <ImagePlus size={21} />
        <div><h2>Identité de la boutique & impression</h2><p>Logo et coordonnées qui apparaîtront sur les bons, factures et rapports de cette boutique.</p></div>
      </div>
      {loading ? <p className="muted">Chargement des informations…</p> : (
        <form onSubmit={save}>
          <div className="store-print-logo-row">
            <div className="store-print-logo-preview">
              {profile.logo_url ? <img src={profile.logo_url} alt={`Logo ${storeName}`} /> : <ImagePlus size={28} />}
            </div>
            <div className="store-print-logo-actions">
              <strong>{storeName}</strong>
              <small>Logo PNG, JPG ou WEBP · 5 Mo maximum</small>
              {canEdit && <label className="secondary-button store-print-upload">
                <Upload size={15} /> {uploading ? 'Chargement…' : 'Importer le logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={event => { void uploadLogo(event.target.files?.[0]); event.currentTarget.value = '' }} />
              </label>}
              {canEdit && profile.logo_url && <button type="button" className="secondary-button" onClick={() => void removeLogo()}><Trash2 size={15} /> Retirer le logo</button>}
            </div>
          </div>
          <div className="storefront-photo-settings">
            <div className="storefront-photo-heading"><strong>Photos de la landing page</strong><small>Choisissez vous-même les 5 photos affichées sur votre boutique : couverture, trois cartes de collection et section éditoriale. Aucune photo automatique ne sera utilisée.</small></div>
            <div className="storefront-photo-grid">
              {photoSlots.map(slot => <div className="storefront-photo-card" key={slot.key}>
                <div className="storefront-photo-preview">{landingPhotos[slot.key] ? <img src={landingPhotos[slot.key]} alt={slot.label}/> : <ImagePlus size={25}/>}</div>
                <strong>{slot.label}</strong>
                {canEdit && <label className="secondary-button store-print-upload"><Upload size={14}/>{photoUploading === slot.key ? 'Chargement…' : landingPhotos[slot.key] ? 'Remplacer la photo' : 'Ajouter une photo'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!photoUploading} onChange={event => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (!file) return; void (async () => { if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError('Choisissez une image PNG, JPG ou WEBP de 5 Mo maximum.'); return } setPhotoUploading(slot.key); setError(''); try { const { error: uploadError } = await supabase.storage.from('store-logos').upload(`${storeId}/landing/${slot.key}`, file, { upsert: true, contentType: file.type, cacheControl: '3600' }); if (uploadError) throw uploadError; const url = supabase.storage.from('store-logos').getPublicUrl(`${storeId}/landing/${slot.key}`).data.publicUrl; setLandingPhotos(current => ({ ...current, [slot.key]: `${url}?v=${Date.now()}` })); setNotice('Photo ajoutée à la landing page.'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Chargement de la photo impossible.'); } finally { setPhotoUploading(null); } })() }}/></label>}
                {canEdit && landingPhotos[slot.key] && <button type="button" className="secondary-button" onClick={async () => { const { error: removeError } = await supabase.storage.from('store-logos').remove([`${storeId}/landing/${slot.key}`]); if (removeError) setError(removeError.message); else setLandingPhotos(current => { const next = { ...current }; delete next[slot.key]; return next }); }}>Retirer</button>}
              </div>)}
            </div>
          </div>
          <div className="store-print-fields">
            <label className="field"><span><Phone size={14} /> Téléphone</span><input value={profile.phone || ''} onChange={event => update('phone', event.target.value)} placeholder="Ex. : 0550 00 00 00" disabled={!canEdit} /></label>
            <label className="field"><span><MessageCircle size={14} /> WhatsApp</span><input value={profile.whatsapp || ''} onChange={event => update('whatsapp', event.target.value)} placeholder="Numéro avec indicatif, ex. +213…" disabled={!canEdit} /></label>
            <label className="field store-print-address"><span><MapPin size={14} /> Adresse de la boutique</span><textarea rows={2} value={profile.address || ''} onChange={event => update('address', event.target.value)} placeholder="Adresse complète de la boutique" disabled={!canEdit} /></label>
          </div>
          {error && <p className="error-message" role="alert">{error}</p>}
          {notice && <p className="success-message" role="status">{notice}</p>}
          {canEdit ? <button type="submit" className="primary-button" disabled={saving || uploading}><Save size={16} /> {saving ? 'Enregistrement…' : 'Enregistrer les informations'}</button> : <p className="muted">Seuls les administrateurs et managers peuvent modifier ces informations.</p>}
        </form>
      )}
      <StoreShippingRates storeId={storeId} canEdit={canEdit} />
    </section>
  )
}
