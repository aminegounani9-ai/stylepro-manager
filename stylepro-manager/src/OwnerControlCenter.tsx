import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, Database, Download, HardDrive, History, LogOut, RefreshCw, ShieldCheck, Trash2, Users, Wifi, X, XCircle } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import './owner-control-center.css'

type Overview = {
  database_size_bytes: number
  users_total: number
  stores_total: number
  products_total: number
  variants_total: number
  storage_objects: number
  storage_size_bytes: number
  online_users: number
  errors_total: number
  logins_total: number
  checked_at: string
}
type LogRow = { id: number; email: string | null; error_type?: string; message?: string; stack?: string | null; path?: string | null; event_type?: string; user_agent?: string | null; created_at: string }
type PresenceRow = { user_id: string; email: string; full_name: string | null; last_seen_at: string; current_path: string | null }

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return (bytes / Math.pow(1024, index)).toFixed(index > 1 ? 2 : 0) + ' ' + units[index]
}
const dateLabel = (value: string) => new Date(value).toLocaleString('fr-FR')

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return
  const headers = [...new Set(rows.flatMap(row => Object.keys(row)))]
  const cell = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
  const csv = '\uFEFF' + [headers.map(cell).join(';'), ...rows.map(row => headers.map(key => cell(row[key])).join(';'))].join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function OwnerTelemetry() {
  const [ownerShortcut, setOwnerShortcut] = useState(false)
  useEffect(() => {
    let disposed = false
    let activeUser: User | null = null
    const sendHeartbeat = async (user: User) => {
      if (disposed) return
      await supabase.rpc('owner_control_heartbeat', {
        p_path: window.location.pathname,
        p_full_name: String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? ''),
      })
    }
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setOwnerShortcut(session?.user?.email?.toLowerCase() === 'gnnamine@gmail.com')
      activeUser = session?.user ?? null
      if (!session?.user) return
      const user = session.user
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        window.setTimeout(() => {
          void supabase.rpc('owner_control_log_login', { p_event: event, p_user_agent: navigator.userAgent })
        }, 0)
      }
      void sendHeartbeat(user)
    })
    const heartbeatTimer = window.setInterval(() => {
      if (activeUser) void sendHeartbeat(activeUser)
    }, 60_000)
    void supabase.auth.getUser().then(({ data }) => {
      setOwnerShortcut(data.user?.email?.toLowerCase() === 'gnnamine@gmail.com')
      activeUser = data.user
      if (data.user) void sendHeartbeat(data.user)
    })
    const onError = (event: ErrorEvent) => {
      void supabase.rpc('owner_control_log_error', {
        p_type: 'JavaScript',
        p_message: event.message || 'Erreur JavaScript inconnue',
        p_stack: event.error instanceof Error ? event.error.stack ?? null : null,
        p_path: window.location.pathname,
        p_user_agent: navigator.userAgent,
      })
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason
      void supabase.rpc('owner_control_log_error', {
        p_type: 'Promise rejection',
        p_message: reason instanceof Error ? reason.message : String(reason ?? 'Promise rejetée'),
        p_stack: reason instanceof Error ? reason.stack ?? null : null,
        p_path: window.location.pathname,
        p_user_agent: navigator.userAgent,
      })
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      disposed = true
      window.clearInterval(heartbeatTimer)
      listener.subscription.unsubscribe()
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return ownerShortcut ? <a className="owner-shortcut" href="/owner-control"><ShieldCheck size={16}/> Owner Control Center</a> : null
}

export default function OwnerControlCenter() {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [authorized, setAuthorized] = useState(false)
  const [checking, setChecking] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [errors, setErrors] = useState<LogRow[]>([])
  const [logins, setLogins] = useState<LogRow[]>([])
  const [presence, setPresence] = useState<PresenceRow[]>([])
  const [tab, setTab] = useState<'overview' | 'errors' | 'logins'>('overview')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData.user) throw new Error('Connectez-vous avec le compte propriétaire.')
      setUser(authData.user)
      if (authData.user.email?.toLowerCase() !== 'gnnamine@gmail.com') {
        setAuthorized(false)
        throw new Error('Accès refusé. Ce centre est strictement réservé au propriétaire.')
      }
      const { data: owner, error: ownerError } = await supabase.rpc('owner_control_is_owner')
      if (ownerError || owner !== true) throw new Error('Vérification propriétaire refusée par Supabase.')
      setAuthorized(true)
      const [metrics, errorRows, loginRows, presenceRows] = await Promise.all([
        supabase.rpc('owner_control_overview'),
        supabase.from('owner_error_logs').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('owner_login_history').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('owner_presence').select('*').gt('last_seen_at', new Date(Date.now() - 3 * 60_000).toISOString()).order('last_seen_at', { ascending: false }),
      ])
      if (metrics.error) throw metrics.error
      if (errorRows.error) throw errorRows.error
      if (loginRows.error) throw loginRows.error
      if (presenceRows.error) throw presenceRows.error
      setOverview(metrics.data as Overview)
      setErrors((errorRows.data ?? []) as LogRow[])
      setLogins((loginRows.data ?? []) as LogRow[])
      setPresence((presenceRows.data ?? []) as PresenceRow[])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de charger le centre de contrôle.')
    } finally {
      setLoading(false)
      setChecking(false)
    }
  }, [])

  // Initial data loading and the one-minute refresh are intentionally started by this effect.
  /* eslint-disable react-hooks/set-state-in-effect -- The effect starts the initial load and periodic refresh. */
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 60_000)
    return () => window.clearInterval(timer)
  }, [load])
  /* eslint-enable react-hooks/set-state-in-effect */

  const clearLogs = async (kind: 'errors' | 'logins' | 'all') => {
    const label = kind === 'errors' ? 'tous les journaux d’erreurs' : kind === 'logins' ? 'tout l’historique des connexions' : 'tous les journaux'
    const confirmation = window.prompt('Action irréversible : ' + label + '.\nTapez SUPPRIMER pour confirmer.')
    if (confirmation !== 'SUPPRIMER') return
    const { error: clearError } = await supabase.rpc('owner_control_clear_logs', { p_kind: kind })
    if (clearError) {
      setError(clearError.message)
      return
    }
    await load()
  }

  if (checking) return <main className="owner-shell"><div className="owner-loading">Vérification sécurisée du propriétaire…</div></main>
  if (!user) return <main className="owner-shell"><section className="owner-denied"><ShieldCheck size={42}/><h1>Owner Control Center</h1><p>Connexion sécurisée réservée à gnnamine@gmail.com.</p>{error && <p className="owner-login-error">{error}</p>}<form className="owner-login-form" onSubmit={async event => { event.preventDefault(); setSigningIn(true); setError(''); const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password }); setSigningIn(false); if (loginError) setError(loginError.message); else await load() }}><input type="email" autoComplete="username" placeholder="Adresse e-mail" value={email} onChange={event => setEmail(event.target.value)} required/><input type="password" autoComplete="current-password" placeholder="Mot de passe" value={password} onChange={event => setPassword(event.target.value)} required/><button disabled={signingIn}>{signingIn ? 'Connexion…' : 'Se connecter'}</button></form><button className="owner-back" onClick={() => { window.location.href = '/' }}>Retour à StylePro</button></section></main>
  if (!authorized) return <main className="owner-shell"><section className="owner-denied"><ShieldCheck size={42}/><h1>Owner Control Center</h1><p>{error || 'Accès réservé au propriétaire.'}</p><button onClick={() => { void supabase.auth.signOut().then(() => { window.location.href = '/' }) }}>Quitter</button></section></main>

  const cards = overview ? [
    { label: 'Base de données', value: formatBytes(overview.database_size_bytes), detail: 'Taille PostgreSQL', icon: Database },
    { label: 'Stockage fichiers', value: formatBytes(overview.storage_size_bytes), detail: overview.storage_objects + ' objets', icon: HardDrive },
    { label: 'Utilisateurs', value: String(overview.users_total), detail: 'Comptes Auth', icon: Users },
    { label: 'En ligne', value: String(overview.online_users), detail: 'Actifs dans les 3 dernières minutes', icon: Wifi },
    { label: 'Erreurs', value: String(overview.errors_total), detail: 'Historique collecté', icon: AlertTriangle },
    { label: 'Connexions', value: String(overview.logins_total), detail: 'Événements de connexion', icon: History },
    { label: 'Boutiques', value: String(overview.stores_total), detail: 'Espaces enregistrés', icon: Activity },
    { label: 'Articles / variantes', value: overview.products_total + ' / ' + overview.variants_total, detail: 'Catalogue total', icon: Database },
  ] : []

  const exportErrors = () => downloadCsv('stylepro-erreurs.csv', errors.map(row => ({ date: dateLabel(row.created_at), type: row.error_type, utilisateur: row.email, message: row.message, page: row.path, stack: row.stack })))
  const exportLogins = () => downloadCsv('stylepro-historique-connexions.csv', logins.map(row => ({ date: dateLabel(row.created_at), email: row.email, evenement: row.event_type, navigateur: row.user_agent })))

  return <main className="owner-shell">
    <header className="owner-header">
      <div className="owner-brand"><div className="owner-mark"><ShieldCheck size={24}/></div><div><span>STYLEPRO MANAGER</span><h1>Owner Control Center</h1><small>Console privée du propriétaire</small></div></div>
      <div className="owner-header-actions"><div className="owner-account"><span className="owner-live-dot"/> {user?.email}<button title="Actualiser" onClick={() => void load()} disabled={loading}><RefreshCw size={17}/></button><button title="Déconnexion" onClick={() => void supabase.auth.signOut().then(() => { window.location.href = '/' })}><LogOut size={17}/></button></div><a className="owner-close" href="/" aria-label="Fermer Owner Control Center" title="Fermer et retourner à StylePro"><X size={19}/><span>Fermer</span></a></div>
    </header>
    {error && <div className="owner-alert"><AlertTriangle size={18}/>{error}<button onClick={() => setError('')}><XCircle size={17}/></button></div>}
    <section className="owner-welcome"><div><span className="owner-eyebrow">SUPER ADMIN · PRIVATE ACCESS</span><h2>Vue globale de votre plateforme</h2><p>Surveillance de Supabase, activité des utilisateurs, incidents et historique.</p></div><div className="owner-health"><span className="owner-live-dot"/><strong>Base connectée</strong><small>{overview ? 'Dernière vérification : ' + dateLabel(overview.checked_at) : 'En attente'}</small></div></section>
    <nav className="owner-tabs">
      <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Vue d’ensemble</button>
      <button className={tab === 'errors' ? 'active' : ''} onClick={() => setTab('errors')}>Erreurs <b>{errors.length}</b></button>
      <button className={tab === 'logins' ? 'active' : ''} onClick={() => setTab('logins')}>Historique login <b>{logins.length}</b></button>
    </nav>
    {tab === 'overview' && <>
      <section className="owner-metrics">{cards.map(card => { const Icon = card.icon; return <article className="owner-metric" key={card.label}><div className="owner-metric-icon"><Icon size={19}/></div><span>{card.label}</span><strong>{card.value}</strong><small>{card.detail}</small></article> })}</section>
      <section className="owner-panel"><div className="owner-panel-title"><div><h3>Utilisateurs actuellement en ligne</h3><p>Présence actualisée automatiquement chaque minute.</p></div><span className="owner-count">{presence.length} actif(s)</span></div>
        {presence.length ? <div className="owner-table-wrap"><table><thead><tr><th>Utilisateur</th><th>Email</th><th>Page actuelle</th><th>Dernière activité</th></tr></thead><tbody>{presence.map(row => <tr key={row.user_id}><td>{row.full_name || 'Utilisateur'}</td><td>{row.email}</td><td>{row.current_path || '—'}</td><td>{dateLabel(row.last_seen_at)}</td></tr>)}</tbody></table></div> : <div className="owner-empty">Aucun utilisateur actif détecté pour le moment.</div>}
      </section>
    </>}
    {tab === 'errors' && <section className="owner-panel"><div className="owner-panel-title"><div><h3>Historique des erreurs</h3><p>Erreurs JavaScript et promesses non traitées collectées depuis les navigateurs.</p></div><div className="owner-actions"><button onClick={exportErrors}><Download size={16}/> Excel / CSV</button><button className="danger" onClick={() => void clearLogs('errors')}><Trash2 size={16}/> Vider</button></div></div>
      <div className="owner-table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Utilisateur</th><th>Message</th><th>Page</th></tr></thead><tbody>{errors.map(row => <tr key={row.id}><td>{dateLabel(row.created_at)}</td><td><span className="owner-tag danger-tag">{row.error_type}</span></td><td>{row.email || '—'}</td><td className="owner-message" title={row.stack || ''}>{row.message}</td><td>{row.path || '—'}</td></tr>)}</tbody></table></div>{!errors.length && <div className="owner-empty">Aucune erreur enregistrée.</div>}
    </section>}
    {tab === 'logins' && <section className="owner-panel"><div className="owner-panel-title"><div><h3>Historique des connexions</h3><p>Connexions et renouvellements de session observés dans l’application.</p></div><div className="owner-actions"><button onClick={exportLogins}><Download size={16}/> Excel / CSV</button><button className="danger" onClick={() => void clearLogs('logins')}><Trash2 size={16}/> Vider</button></div></div>
      <div className="owner-table-wrap"><table><thead><tr><th>Date</th><th>Email</th><th>Événement</th><th>Navigateur / appareil</th></tr></thead><tbody>{logins.map(row => <tr key={row.id}><td>{dateLabel(row.created_at)}</td><td>{row.email}</td><td><span className="owner-tag">{row.event_type}</span></td><td>{row.user_agent || '—'}</td></tr>)}</tbody></table></div>{!logins.length && <div className="owner-empty">Aucun événement de connexion enregistré.</div>}
    </section>}
    <footer className="owner-footer">Accès propriétaire uniquement · gnnamine@gmail.com · Actualisation automatique : 60 s</footer>
  </main>
}
