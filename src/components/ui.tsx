import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Card({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-line bg-panel', className)} {...p}>{children}</div>
}
export function CardHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="min-w-0">
        <h3 className="text-sm font-medium text-fg">{title}</h3>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'outline' | 'danger'; size?: 'sm' | 'md'; loading?: boolean }
export const Button = forwardRef<HTMLButtonElement, BtnProps>(({ className, variant = 'primary', size = 'md', loading, disabled, children, ...p }, ref) => (
  <button
    ref={ref}
    disabled={disabled || loading}
    className={cn(
      'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all active:scale-[.98] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
      size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm',
      variant === 'primary' && 'bg-brand text-black hover:bg-yellow-300',
      variant === 'ghost' && 'text-muted hover:bg-panel-2 hover:text-fg',
      variant === 'outline' && 'border border-line bg-panel text-fg hover:border-brand/60 hover:text-brand',
      variant === 'danger' && 'bg-down/15 text-down hover:bg-down/25',
      className,
    )}
    {...p}
  >
    {loading && <Loader2 className="size-4 animate-spin" />}
    {children}
  </button>
))

const field = 'w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-zinc-600 outline-none transition focus:border-brand/70 focus:ring-2 focus:ring-brand/15'
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(field, 'h-10', className)} {...p} />
))
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(field, 'h-10 pr-8', className)} {...p} />
))
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(field, 'min-h-20 py-2', className)} {...p} />
))
export function Label({ children, hint, className }: { children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cn('mb-1.5 flex items-baseline justify-between gap-2 text-xs font-medium text-muted', className)}>
      <span>{children}</span>
      {hint && <span className="font-normal text-zinc-500">{hint}</span>}
    </label>
  )
}

export function Badge({ children, tone = 'muted', className }: { children: ReactNode; tone?: 'muted' | 'up' | 'down' | 'warn'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
        tone === 'muted' && 'bg-panel-2 text-muted',
        tone === 'up' && 'bg-up-dim text-up',
        tone === 'down' && 'bg-down-dim text-down',
        tone === 'warn' && 'bg-warn/15 text-warn',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        className={cn('anim max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-line bg-panel p-5 sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-panel-2 hover:text-fg cursor-pointer" aria-label="Fechar"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 rounded-2xl bg-brand-dim p-3 text-brand">{icon}</div>
      <p className="font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-muted', className)} />
}

export function PageTitle({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 pr-12 lg:pr-0">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  )
}

export function AssetDot({ color, symbol }: { color?: string | null; symbol: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full text-[10px] font-bold text-black" style={{ background: color || colorFor(symbol) }}>
      {symbol.slice(0, 4)}
    </span>
  )
}

const PALETTE = ['#f7931a', '#8b9cf6', '#14f195', '#f472b6', '#38bdf8', '#facc15', '#a78bfa', '#fb923c', '#2dd4bf', '#e879f9']
const KNOWN: Record<string, string> = { BTC: '#f7931a', ETH: '#8b9cf6', SOL: '#14f195', USDT: '#26a17b', USDC: '#2775ca' }
export function colorFor(symbol: string) {
  if (KNOWN[symbol]) return KNOWN[symbol]
  let h = 0
  for (const c of symbol) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
