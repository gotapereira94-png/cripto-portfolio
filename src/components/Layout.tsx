import { NavLink, Outlet, useNavigate } from 'react-router'
import { BarChart3, History, LayoutDashboard, LineChart, LogOut, Plus, Settings, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/ativos', label: 'Meus ativos', icon: Wallet },
  { to: '/historico', label: 'Histórico', icon: History },
  { to: '/analises', label: 'Análises', icon: BarChart3 },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

export default function Layout() {
  const nav = useNavigate()
  return (
    <div className="min-h-dvh lg:pl-60">
      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-bg px-3 py-5 lg:flex">
        <div className="mb-8 flex items-center gap-2.5 px-3">
          <div className="grid size-8 place-items-center rounded-lg bg-brand text-black"><LineChart className="size-4" /></div>
          <span className="font-semibold tracking-tight">Portfólio <span className="text-brand">Cripto</span></span>
        </div>
        <button onClick={() => nav('/nova')} className="mb-5 flex h-10 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-black transition hover:bg-yellow-300 cursor-pointer">
          <Plus className="size-4" /> Nova operação
        </button>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition', isActive ? 'bg-brand-dim text-fg ring-1 ring-brand/25' : 'text-muted hover:bg-panel/60 hover:text-fg')}>
              {({ isActive }) => (<><Icon className={cn('size-4', isActive && 'text-brand')} />{label}</>)}
            </NavLink>
          ))}
        </nav>
        <button onClick={() => supabase.auth.signOut()} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted hover:bg-panel/60 hover:text-fg cursor-pointer">
          <LogOut className="size-4" /> Sair
        </button>
      </aside>

      <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
        <Outlet />
      </main>

      {/* Mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="grid grid-cols-5">
          {[NAV[0], NAV[1], null, NAV[2], NAV[3]].map((item, i) =>
            item ? (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('flex flex-col items-center gap-1 py-2.5 text-[10px]', isActive ? 'text-brand' : 'text-muted')}>
                <item.icon className="size-5" />
                {item.label.replace('Meus ativos', 'Ativos')}
              </NavLink>
            ) : (
              <div key={i} className="flex justify-center">
                <button onClick={() => nav('/nova')} aria-label="Nova operação" className="-mt-5 grid size-14 place-items-center rounded-full bg-brand text-black shadow-lg shadow-brand/25 transition active:scale-95 cursor-pointer">
                  <Plus className="size-6" />
                </button>
              </div>
            ),
          )}
        </div>
      </nav>
      <NavLink to="/configuracoes" className="fixed top-4 right-4 z-30 rounded-xl border border-line bg-panel p-2 text-muted lg:hidden" aria-label="Configurações">
        <Settings className="size-4" />
      </NavLink>
    </div>
  )
}
