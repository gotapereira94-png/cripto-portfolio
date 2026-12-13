import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Assets from './pages/Assets'
import NewOperation from './pages/NewOperation'
import HistoryPage from './pages/History'
import Analytics from './pages/Analytics'
import SettingsPage from './pages/Settings'
import { Spinner } from './components/ui'

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } })

function Gate() {
  const { session, ready } = useAuth()
  if (!ready) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>
  if (!session) return <Login />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="ativos" element={<Assets />} />
        <Route path="nova" element={<NewOperation />} />
        <Route path="editar/:id" element={<NewOperation />} />
        <Route path="historico" element={<HistoryPage />} />
        <Route path="analises" element={<Analytics />} />
        <Route path="configuracoes" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <HashRouter><Gate /></HashRouter>
        <Toaster theme="dark" position="top-center" toastOptions={{ style: { background: '#18181c', border: '1px solid #26262c', color: '#ededf0' } }} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
