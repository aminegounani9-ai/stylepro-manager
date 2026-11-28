import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Storefront from './Storefront'
import ErrorBoundary from './ErrorBoundary'
import OwnerControlCenter, { OwnerTelemetry } from './OwnerControlCenter'

const isStorefront = window.location.pathname.startsWith('/shop/')
const isOwnerControl = window.location.pathname === '/owner-control' || window.location.pathname.startsWith('/owner-control/')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isStorefront ? <Storefront /> : isOwnerControl ? <OwnerControlCenter /> : <><App /><OwnerTelemetry /></>}
    </ErrorBoundary>
  </StrictMode>,
)
