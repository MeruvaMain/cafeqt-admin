import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import AdminApp from './AdminApp'
import { ErrorBoundary, ToastProvider } from '../components/ui'
import { configured } from '../lib/supabase'
import { NotConfigured } from '../components/Login'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary><ToastProvider>{configured ? <AdminApp /> : <NotConfigured />}</ToastProvider></ErrorBoundary>
  </StrictMode>,
)
