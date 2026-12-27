import { useDismiss } from './useDismiss'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { spaceOf } from './navigation'
import type { NavSpace, ViewKey } from './navigation'

type NavProps = { spaces: NavSpace[]; view: ViewKey; onNavigate: (view: ViewKey) => void }
type RailProps = NavProps & { shopUrl?: string; onOpenShop?: (event: MouseEvent<HTMLAnchorElement>) => void }

/** Side rail on computers and tablets: one entry per space, its modules in a flyout. */
export function WorkspaceRail({ spaces, view, onNavigate, shopUrl, onOpenShop }: RailProps) {
  const current = spaceOf(spaces, view)
  return (
    <nav className="ws-rail" aria-label="Espaces de travail">
      {spaces.map(space => {
        const Icon = space.icon
        const active = space.key === current?.key
        return (
          <div className={`ws-space ${active ? 'is-active' : ''}`} key={space.key}>
            <button
              type="button"
              className="ws-space-button"
              aria-current={active ? 'true' : undefined}
              onClick={event => { onNavigate(active ? view : space.modules[0].view); event.currentTarget.blur() }}
            >
              <span className="ws-space-icon"><Icon size={21} /></span>
              <span className="ws-space-label">{space.label}</span>
            </button>
            {space.modules.length > 1 && (
              <div className="ws-flyout">
                <strong>{space.label}</strong>
                {space.modules.map(module => {
                  const ModuleIcon = module.icon
                  return (
                    <button
                      type="button"
                      key={module.view}
                      className={module.view === view ? 'is-active' : undefined}
                      onClick={event => { onNavigate(module.view); event.currentTarget.blur() }}
                    >
                      <ModuleIcon size={18} /> <span>{module.label}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
      {shopUrl && (
        <a className="ws-shop-link" href={shopUrl} target="_blank" rel="noopener noreferrer" title="Voir la boutique en ligne" onClick={onOpenShop}>
          <ExternalLink size={19} /> <span>Landing Page</span>
        </a>
      )}
    </nav>
  )
}

/** Tabs of the current space. */
export function WorkspaceTabs({ spaces, view, onNavigate }: NavProps) {
  const listRef = useRef<HTMLElement>(null)
  const modules = spaceOf(spaces, view)?.modules ?? []
  useEffect(() => {
    const list = listRef.current
    const tab = list?.querySelector<HTMLElement>('[aria-current="page"]')
    if (list && tab) list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' })
  }, [view])
  if (!modules.length) return null
  return (
    <nav className="ws-tabs" aria-label="Modules" ref={listRef}>
      {modules.map(module => {
        const Icon = module.icon
        return (
          <button type="button" key={module.view} aria-current={module.view === view ? 'page' : undefined} onClick={() => onNavigate(module.view)}>
            <Icon size={17} /> <span>{module.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

/** Bottom bar on phones. */
export function WorkspaceBottomBar({ spaces, view, onNavigate }: NavProps) {
  const current = spaceOf(spaces, view)
  return (
    <nav className="ws-bottom" aria-label="Espaces de travail">
      {spaces.map(space => {
        const Icon = space.icon
        const active = space.key === current?.key
        return (
          <button type="button" key={space.key} aria-current={active ? 'true' : undefined} onClick={() => onNavigate(active ? view : space.modules[0].view)}>
            <span><Icon size={21} /></span>
            <small>{space.label}</small>
          </button>
        )
      })}
    </nav>
  )
}

/** Account menu: identity, language, print format and sign-out. */
export function AccountMenu({ initial, name, email, children }: { initial: string; name: string; email?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useDismiss(open, rootRef, () => setOpen(false))
  return (
    <div className="ws-account" ref={rootRef}>
      <button type="button" className="ws-avatar" aria-label="Ouvrir le menu du compte" aria-expanded={open} onClick={() => setOpen(value => !value)}>{initial}</button>
      {open && (
        <div className="ws-account-menu">
          <div className="ws-account-id"><strong>{name}</strong>{email && <small>{email}</small>}</div>
          {children}
        </div>
      )}
    </div>
  )
}
