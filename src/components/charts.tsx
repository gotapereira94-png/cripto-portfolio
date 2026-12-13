import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import type Decimal from 'decimal.js'
import { AlertTriangle } from 'lucide-react'
import { fetchDailyHistory } from '@/lib/prices'
import { portfolioTimeline } from '@/lib/finance/portfolio'
import { toInput, type Asset, type OperationRow } from '@/lib/data'
import { money, pct } from '@/lib/format'
import { colorFor, Spinner } from './ui'

const compact = (n: number) =>
  Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')}M` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : n.toFixed(0)
const tip = { contentStyle: { background: '#0c0c0c', border: '1px solid #facc1540', borderRadius: 12, fontSize: 12 }, labelStyle: { color: '#9a9a9a' } }
const shortDate = (d: string) => { const [, m, day] = d.split('-'); return `${day}/${m}` }

/** Evolução do patrimônio com preços históricos reais da CoinGecko. Sem preço histórico → aviso, nunca valor inventado. */
export function EvolutionChart({ assets, operations, days, height = 260 }: { assets: Asset[]; operations: OperationRow[]; days: number; height?: number }) {
  const today = new Date().toISOString().slice(0, 10)
  const firstOp = operations.length ? operations.reduce((m, o) => (o.occurred_at < m ? o.occurred_at : m), operations[0].occurred_at).slice(0, 10) : today
  const windowStart = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10)
  const from = firstOp > windowStart ? firstOp : windowStart
  const span = Math.ceil((Date.now() - new Date(from + 'T00:00:00Z').getTime()) / 86400000) + 1
  const usedAssets = useMemo(() => { const ids = new Set(operations.map((o) => o.asset_id)); return assets.filter((a) => ids.has(a.id) && a.coingecko_id) }, [assets, operations])

  const hist = useQueries({
    queries: usedAssets.map((a) => ({
      queryKey: ['history', a.coingecko_id, span],
      queryFn: () => fetchDailyHistory(a.coingecko_id!, span),
      staleTime: 30 * 60_000,
      retry: 1,
    })),
  })
  const loading = hist.some((h) => h.isLoading)
  const failed = hist.some((h) => h.isError)

  const data = useMemo(() => {
    if (loading || !operations.length) return []
    const prices = new Map<string, Map<string, Decimal>>()
    usedAssets.forEach((a, i) => { const d = hist[i]?.data; if (d) prices.set(a.id, d) })
    try {
      return portfolioTimeline(operations.map(toInput), prices, from, today)
    } catch { return [] }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, operations, usedAssets, from, today, ...hist.map((h) => h.dataUpdatedAt)])

  const partial = data.some((p) => p.partial)
  if (!operations.length) return <p className="px-5 pb-5 text-sm text-muted">Registre operações para ver a evolução.</p>
  if (loading) return <div className="grid place-items-center" style={{ height }}><Spinner /></div>

  return (
    <div className="px-2 pb-4">
      {(failed || partial) && (
        <p className="mx-3 mb-2 flex items-center gap-1.5 text-xs text-warn">
          <AlertTriangle className="size-3.5" />
          {failed ? 'Não foi possível buscar parte dos preços históricos agora.' : 'Alguns dias não têm preço histórico para todos os ativos (ativo sem cotação automática).'} Esses dias aparecem incompletos.
        </p>
      )}
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="eq" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#facc15" stopOpacity={0.25} /><stop offset="100%" stopColor="#facc15" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid stroke="#1a1a1a" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: '#6b6b75', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={32} />
          <YAxis tickFormatter={compact} tick={{ fill: '#6b6b75', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
          <Tooltip {...tip} labelFormatter={(d) => shortDate(String(d)) + (data.find((x) => x.date === d)?.partial ? ' (incompleto)' : '')} formatter={(v, n) => [money(Number(v)), n === 'equity' ? 'Patrimônio' : 'Custo da carteira']} />
          <Area type="monotone" dataKey="costBasis" stroke="#6b6b75" strokeDasharray="4 4" fill="none" strokeWidth={1.5} isAnimationActive={false} />
          <Area type="monotone" dataKey="equity" stroke="#facc15" fill="url(#eq)" strokeWidth={2} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
      <div className="mt-1 flex gap-4 px-3 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-brand" />Patrimônio</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded border-t border-dashed border-muted" />Custo da carteira</span>
      </div>
    </div>
  )
}

export function DistributionDonut({ items }: { items: { name: string; value: number; color: string }[] }) {
  const total = items.reduce((s, i) => s + i.value, 0)
  if (!total) return <p className="px-5 pb-5 text-sm text-muted">Sem posições com cotação.</p>
  const sorted = [...items].sort((a, b) => b.value - a.value)
  return (
    <div className="flex flex-col items-center gap-4 px-5 pb-5 sm:flex-row lg:flex-col xl:flex-row">
      <div className="relative size-40 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={sorted} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={sorted.length > 1 ? 2 : 0} stroke="none" animationDuration={600}>
              {sorted.map((i) => <Cell key={i.name} fill={i.color} />)}
            </Pie>
            <Tooltip {...tip} formatter={(v) => [money(Number(v)) + ' · ' + pct((Number(v) / total) * 100), '']} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div><p className="text-[10px] text-muted uppercase tracking-wide">ativos</p><p className="num text-lg font-semibold">{sorted.length}</p></div>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {sorted.map((i) => (
          <li key={i.name} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: i.color }} />
            <span className="flex-1">{i.name}</span>
            <span className="num text-muted">{pct((i.value / total) * 100)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function MonthlyBars({ data }: { data: { month: string; realized: number }[] }) {
  if (!data.length) return <p className="px-5 pb-5 text-sm text-muted">Sem vendas registradas ainda.</p>
  const label = (m: string) => { const [y, mm] = m.split('-'); return `${mm}/${y.slice(2)}` }
  return (
    <div className="px-2 pb-4">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#1a1a1a" vertical={false} />
          <XAxis dataKey="month" tickFormatter={label} tick={{ fill: '#6b6b75', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={compact} tick={{ fill: '#6b6b75', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
          <ReferenceLine y={0} stroke="#33333a" />
          <Tooltip {...tip} cursor={{ fill: '#ffffff08' }} labelFormatter={(m) => label(String(m))} formatter={(v) => [money(Number(v)), 'Lucro realizado']} />
          <Bar dataKey="realized" radius={[4, 4, 0, 0]} animationDuration={600}>
            {data.map((d) => <Cell key={d.month} fill={d.realized >= 0 ? '#34d399' : '#f87171'} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export { colorFor }
