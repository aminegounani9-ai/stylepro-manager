import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import ErrorBoundary from '../ErrorBoundary'
import Storefront from './Storefront'

createRoot(document.getElementById('root')!).render(
  <StrictMode><ErrorBoundary><Storefront /></ErrorBoundary></StrictMode>,
)
