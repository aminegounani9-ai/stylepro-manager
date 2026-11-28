import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Storefront from './Storefront'
import ErrorBoundary from './ErrorBoundary'
import OwnerControlCenter, { OwnerTelemetry } from './OwnerControlCenter'
import DemoMode from './DemoMode'
import './stylepro-global-refresh.css'

const isStorefront = window.location.pathname.startsWith('/shop/')
const isOwnerControl = window.location.pathname === '/owner-control' || window.location.pathname.startsWith('/owner-control/')
const isDemo = window.location.pathname === '/demo' || window.location.pathname.startsWith('/demo/')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isStorefront ? <Storefront /> : isOwnerControl ? <OwnerControlCenter /> : isDemo ? <DemoMode /> : <><App /><OwnerTelemetry /></>}
    </ErrorBoundary>
  </StrictMode>,
)
