import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, Crown, Flame, Globe2, Snowflake } from 'lucide-react'
import { fetchGlobal, fetchMarkets, type MarketCoin } from '@/lib/prices'
import type { Asset } from '@/lib/data'
import { pct, price } from '@/lib/format'
import { Card, CardHeader, Spinner } from './ui'
import { cn } from '@/lib/utils'

/** US$ compacto: 1,2 tri / 34,5 bi / 120 mi. */
export function usdCompact(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—'
  const a = Math.abs(n)
  const f = (v: number, s: string) => `US$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 100 ? 0 : 1 })} ${s}`
  if (a >= 1e12) return f(n / 1e12, 'tri')
  if (a >= 1e9) return f(n / 1e9, 'bi')
  if (a >= 1e6) return f(n / 1e6, 'mi')
  return price(n)
}
const chg = (n: number | null | undefined) => (n == null ? 'text-muted' : n >= 0 ? 'text-up' : 'text-down')

export function useMarkets(assets: Asset[] | undefined) {
  const ids = useMemo(() => [...new Set((assets ?? []).map((a) => a.coingecko_id).filter((x): x is string => !!x))].sort(), [assets])
  return useQuery({ queryKey: ['markets', ids.join(',')], queryFn: () => fetchMarkets(ids), enabled: ids.length > 0, refetchInterval: 180_000, staleTime: 120_000, retry: 1 })
}
export function useGlobal() {
  return useQuery({ queryKey: ['global'], queryFn: fetchGlobal, refetchInterval: 300_000, staleTime: 240_000, retry: 1 })
}

export function Sparkline({ data, up, className, height = 40 }: { data: number[]; up: boolean; className?: string; height?: number }) {
  if (data.length < 2) return <div style={{ height }} />
  const step = Math.max(1, Math.floor(data.length / 60))
  const pts = data.filter((_, i) => i % step === 0)
  const min = Math.min(...pts), max = Math.max(...pts), w = 100, h = 30
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, h - ((v - min) / (max - min || 1)) * (h - 2) - 1])
  const line = xy.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  const color = up ? '#34d399' : '#f87171'
  const gid = `sp-${up ? 'u' : 'd'}`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('w-full', className)} style={{ height }}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".25" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill={`url(#${gid})`} />
      <polyline points={line} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

/** Faixa com a visão geral do mercado cripto. */
export function GlobalStrip() {
  const g = useGlobal()
  const items = [
    { icon: <Globe2 />, label: 'Valor de mercado cripto', value: usdCompact(g.data?.marketCap), sub: g.data ? <span className={chg(g.data.change24h)}>{pct(g.data.change24h, { sign: true })} em 24h</span> : null },
    { icon: <BarChart3 />, label: 'Volume 24h', value: usdCompact(g.data?.volume) },
    { icon: <Crown />, label: 'Dominância BTC', value: g.data ? pct(g.data.btcDominance) : '—', bar: g.data?.btcDominance },
    { icon: <Activity />, label: 'Dominância ETH', value: g.data ? pct(g.data.ethDominance) : '—', bar: g.data?.ethDominance },
  ]
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((it) => (
        <Card key={it.label} className="p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs text-muted [&>svg]:size-3.5 [&>svg]:text-brand">{it.icon}{it.label}</div>
          {g.isLoading ? <Spinner className="size-4" /> : <p className="num truncate text-lg font-semibold">{g.isError ? '—' : it.value}</p>}
          {it.sub && <p className="num mt-0.5 text-xs">{it.sub}</p>}
          {it.bar != null && <div className="mt-2 h-1 rounded-full bg-panel-2"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(it.bar, 100)}%` }} /></div>}
        </Card>
      ))}
    </div>
  )
}

/** Destaques do dia entre os ativos cadastrados. */
export function Movers({ coins }: { coins: MarketCoin[] }) {
  const withChg = coins.filter((c) => c.change24h != null).sort((a, b) => b.change24h! - a.change24h!)
  if (withChg.length < 2) return null
  const best = withChg[0], worst = withChg[withChg.length - 1]
  const Box = ({ c, kind }: { c: MarketCoin; kind: 'up' | 'down' }) => (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-panel-2 px-4 py-3">
      <div className={cn('grid size-9 place-items-center rounded-lg', kind === 'up' ? 'bg-up-dim text-up' : 'bg-down-dim text-down')}>{kind === 'up' ? <Flame className="size-4" /> : <Snowflake className="size-4" />}</div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{kind === 'up' ? 'Maior alta 24h' : 'Maior baixa 24h'}</p>
        <p className="font-medium">{c.symbol} <span className="text-xs font-normal text-muted">{c.name}</span></p>
      </div>
      <p className={cn('num text-sm font-semibold', chg(c.change24h))}>{pct(c.change24h, { sign: true })}</p>
    </div>
  )
  return <div className="grid gap-3 sm:grid-cols-2"><Box c={best} kind="up" /><Box c={worst} kind="down" /></div>
}

/** Cartões de mercado dos ativos cadastrados. */
export function MarketGrid({ coins, loading, error }: { coins: MarketCoin[]; loading: boolean; error: boolean }) {
  return (
    <Card className="mb-4">
      <CardHeader title={<span className="flex items-center gap-2"><span className="size-1.5 animate-pulse rounded-full bg-brand" />Mercado dos seus ativos</span>} sub="Cotação em US$, variação e gráfico de 7 dias (CoinGecko)" />
      {loading ? <div className="grid h-40 place-items-center"><Spinner /></div> : error ? (
        <p className="px-5 pb-5 text-sm text-warn">Não foi possível carregar os dados de mercado agora (limite da CoinGecko). Tente de novo em 1 minuto.</p>
      ) : !coins.length ? (
        <p className="px-5 pb-5 text-sm text-muted">Cadastre ativos com ID do CoinGecko para ver o mercado aqui.</p>
      ) : (
        <div className="space-y-4 px-5 pb-5">
          <Movers coins={coins} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...coins].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9)).map((c) => {
              const up = (c.change7d ?? c.change24h ?? 0) >= 0
              const range = c.high24h != null && c.low24h != null && c.high24h > c.low24h ? ((c.price - c.low24h) / (c.high24h - c.low24h)) * 100 : null
              return (
                <div key={c.id} className="group rounded-xl border border-line bg-panel-2/60 p-4 transition hover:border-brand/40">
                  <div className="flex items-center gap-3">
                    <img src={c.image} alt="" className="size-8 rounded-full bg-white/5" loading="lazy" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-tight">{c.symbol}</p>
                      <p className="truncate text-xs text-muted">{c.name}{c.rank ? ` · #${c.rank}` : ''}</p>
                    </div>
                    <div className="text-right">
                      <p className="num font-semibold">{price(c.price)}</p>
                      <p className={cn('num flex items-center justify-end gap-0.5 text-xs', chg(c.change24h))}>
                        {(c.change24h ?? 0) >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{pct(c.change24h, { sign: true })}
                      </p>
                    </div>
                  </div>
                  <Sparkline data={c.sparkline} up={up} className="mt-3" />
                  <div className="mt-2 flex justify-between text-[11px] text-muted"><span>7 dias</span><span className={cn('num', chg(c.change7d))}>{pct(c.change7d, { sign: true })}</span></div>
                  {range != null && (
                    <div className="mt-3">
                      <div className="relative h-1 rounded-full bg-line"><div className="absolute -top-0.5 size-2 -translate-x-1/2 rounded-full bg-brand" style={{ left: `${range}%` }} /></div>
                      <div className="num mt-1 flex justify-between text-[10px] text-muted"><span>mín 24h {price(c.low24h)}</span><span>máx {price(c.high24h)}</span></div>
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[11px]">
                    <div><p className="text-muted">Mkt cap</p><p className="num truncate">{usdCompact(c.marketCap)}</p></div>
                    <div><p className="text-muted">Volume</p><p className="num truncate">{usdCompact(c.volume)}</p></div>
                    <div><p className="text-muted">Do topo</p><p className={cn('num truncate', chg(c.athChange))}>{pct(c.athChange)}</p></div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}
