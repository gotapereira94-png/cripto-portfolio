import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Circle, Coins, Plus, Receipt, RefreshCw, Sparkles, TrendingUp, Wallet } from 'lucide-react'
import { usePortfolio } from '@/lib/data'
import { ago, money, pct, price, qty, tone } from '@/lib/format'
import { AssetDot, Button, Card, CardHeader, PageTitle, Spinner, colorFor } from '@/components/ui'
import { DistributionDonut, EvolutionChart } from '@/components/charts'
import { QuoteBadge } from '@/components/QuoteBadge'
import { GlobalStrip, MarketGrid, useMarkets } from '@/components/market'
import { cn } from '@/lib/utils'

export default function Dashboard() {
  const p = usePortfolio()
  const nav = useNavigate()
  const [days, setDays] = useState(90)
  const mk = useMarkets(p.assets)
  const market = <MarketGrid coins={mk.data ?? []} loading={mk.isLoading} error={mk.isError} />

  if (p.loading) return <div className="grid h-[60vh] place-items-center"><Spinner /></div>
  if (p.error) return <p className="text-down">Erro ao carregar: {(p.error as Error).message}</p>
  const s = p.summary!

  if (!p.operations.length) {
    const steps = [
      { done: true, label: 'Criar sua conta' },
      { done: p.assets.length > 0, label: 'Cadastrar seus ativos', to: '/ativos' },
      { done: false, label: 'Registrar a primeira compra', to: '/nova' },
      { done: Number(p.settings.exitFeePct) > 0, label: 'Definir a taxa de saída estimada', to: '/configuracoes' },
    ]
    return (
      <div className="anim">
        <PageTitle title="Dashboard" sub="Sua carteira ainda está vazia — enquanto isso, acompanhe o mercado." right={<Button variant="outline" size="sm" onClick={() => { void mk.refetch(); void p.live.refetch() }} loading={mk.isFetching}><RefreshCw className="size-3.5" />Atualizar</Button>} />
        <Card className="brand-glow mb-4 overflow-hidden">
          <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="flex items-center gap-1.5 text-sm text-brand"><Sparkles className="size-4" />Boas-vindas ao seu portfólio</p>
              <p className="num mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{money(0)}</p>
              <p className="mt-2 max-w-md text-sm text-muted">Registre sua primeira compra para ver patrimônio, preço médio, lucro e a evolução da carteira.</p>
              <Button className="mt-4" onClick={() => nav('/nova')}><Plus className="size-4" />Registrar primeira operação</Button>
            </div>
            <div className="rounded-xl border border-line bg-panel-2 p-4 text-sm lg:w-72">
              <p className="mb-3 text-xs font-medium text-muted">Primeiros passos</p>
              <ul className="space-y-2.5">
                {steps.map((st) => (
                  <li key={st.label} className="flex items-center gap-2">
                    {st.done ? <CheckCircle2 className="size-4 text-brand" /> : <Circle className="size-4 text-muted" />}
                    {st.to && !st.done ? <Link to={st.to} className="hover:text-brand">{st.label}</Link> : <span className={cn(st.done && 'text-muted line-through')}>{st.label}</span>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
        <GlobalStrip />
        {market}
      </div>
    )
  }

  const lastLive = p.live.dataUpdatedAt ? new Date(p.live.dataUpdatedAt).toISOString() : null
  const stale = [...p.quotes.entries()].filter(([id, q]) => q.stale && p.ledger?.assets.get(id)?.quantity.gt(0))
  const held = s.assets.filter((a) => a.state.quantity.gt(0)).sort((a, b) => (b.marketValue?.toNumber() ?? 0) - (a.marketValue?.toNumber() ?? 0))
  const unrPct = s.costBasis.isZero() ? null : s.unrealized.div(s.costBasis).times(100)

  return (
    <div className="anim">
      <PageTitle
        title="Dashboard"
        sub={<span className="flex items-center gap-2">Cotações {p.live.isError ? <span className="text-warn">indisponíveis agora</span> : <>atualizadas {ago(lastLive)}</>}</span>}
        right={<Button variant="outline" size="sm" onClick={() => p.live.refetch()} loading={p.live.isFetching}><RefreshCw className="size-3.5" />Atualizar</Button>}
      />

      {(p.ledger?.error || s.missingQuotes.length > 0 || stale.length > 0 || p.live.isError) && (
        <div className="mb-4 space-y-2">
          {p.ledger?.error && <Alert>Há uma inconsistência no histórico: {p.ledger.error}</Alert>}
          {p.live.isError && <Alert>Não foi possível obter cotações automáticas ({(p.live.error as Error).message}). Os valores usam a última cotação salva ou a manual.</Alert>}
          {s.missingQuotes.length > 0 && (
            <Alert>
              Sem cotação para {s.missingQuotes.map((id) => p.assetById.get(id)?.symbol).join(', ')} — fora do patrimônio. <Link to="/ativos" className="underline">Informe uma cotação manual</Link>.
            </Alert>
          )}
          {stale.length > 0 && !p.live.isError && <Alert>Cotação não atualizada para {stale.map(([id]) => p.assetById.get(id)?.symbol).join(', ')}.</Alert>}
        </div>
      )}

      {/* Patrimônio */}
      <Card className="brand-glow mb-4 overflow-hidden">
        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-sm text-muted">Patrimônio total</p>
            <p className="num mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">{money(s.equity)}</p>
            <p className={cn('num mt-2 flex items-center gap-1 text-sm', tone(s.unrealized))}>
              {s.unrealized.gte(0) ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}
              {money(s.unrealized, { sign: true })} {unrPct && <span>({pct(unrPct, { sign: true })})</span>}
              <span className="ml-1 text-muted">não realizado</span>
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel-2 px-4 py-3 text-sm">
            <p className="text-xs text-muted">Se vender tudo agora{Number(p.settings.exitFeePct) > 0 && ` (taxa de saída ${pct(p.settings.exitFeePct)})`}</p>
            <p className="num mt-1 text-lg font-semibold">{money(s.exitNet)}</p>
            <p className={cn('num text-xs', tone(s.exitProfit))}>{money(s.exitProfit, { sign: true })} líquido sobre o custo</p>
          </div>
        </div>
      </Card>

      {/* KPIs */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={<Wallet />} label="Total investido" value={money(s.invested)} />
        <Kpi icon={<TrendingUp />} label="Rentabilidade" value={s.returnPct ? pct(s.returnPct, { sign: true }) : '—'} cls={tone(s.returnPct)} />
        <Kpi icon={<ArrowUpRight />} label="Lucro realizado" value={money(s.realized, { sign: true })} cls={tone(s.realized)} />
        <Kpi icon={<ArrowUpRight />} label="Não realizado" value={money(s.unrealized, { sign: true })} cls={tone(s.unrealized)} />
        <Kpi icon={<Receipt />} label="Total de taxas" value={money(s.fees)} />
        <Kpi icon={<Coins />} label="Ativos em carteira" value={String(s.holdings)} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Evolução do patrimônio"
            sub="Preço histórico diário (CoinGecko)"
            right={
              <div className="flex rounded-lg border border-line p-0.5 text-xs">
                {[30, 90, 365].map((d) => (
                  <button key={d} onClick={() => setDays(d)} className={cn('rounded-md px-2 py-1 cursor-pointer', days === d ? 'bg-brand text-black font-medium' : 'text-muted')}>{d === 365 ? '1a' : `${d}d`}</button>
                ))}
              </div>
            }
          />
          <EvolutionChart assets={p.assets} operations={p.operations} days={days} />
        </Card>
        <Card>
          <CardHeader title="Distribuição" sub="Por valor de mercado" />
          <DistributionDonut items={held.filter((a) => a.marketValue).map((a) => { const as = p.assetById.get(a.assetId)!; return { name: as.symbol, value: a.marketValue!.toNumber(), color: as.color || colorFor(as.symbol) } })} />
        </Card>
      </div>

      <GlobalStrip />
      {market}

      <Card>
        <CardHeader title="Seus ativos" right={<Link to="/ativos" className="text-xs text-muted hover:text-fg">Ver detalhes</Link>} />
        {/* desktop */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-y border-line">
                <th className="px-5 py-2.5 text-left font-medium">Ativo</th>
                <th className="px-3 py-2.5 text-right font-medium">Quantidade</th>
                <th className="px-3 py-2.5 text-right font-medium">Preço médio</th>
                <th className="px-3 py-2.5 text-right font-medium">Cotação</th>
                <th className="px-3 py-2.5 text-right font-medium">Posição</th>
                <th className="px-5 py-2.5 text-right font-medium">Lucro / prejuízo</th>
              </tr>
            </thead>
            <tbody>
              {held.map((a) => {
                const as = p.assetById.get(a.assetId)!
                return (
                  <tr key={a.assetId} className="border-b border-line/60 last:border-0 hover:bg-panel-2/50">
                    <td className="px-5 py-3"><div className="flex items-center gap-3"><AssetDot symbol={as.symbol} color={as.color} /><div><p className="font-medium">{as.symbol}</p><p className="text-xs text-muted">{as.name}</p></div></div></td>
                    <td className="num px-3 text-right">{qty(a.state.quantity)}</td>
                    <td className="num px-3 text-right">{price(a.state.averagePrice)}</td>
                    <td className="px-3 text-right"><p className="num">{a.quote ? price(a.quote.price) : '—'}</p><QuoteBadge quote={a.quote} /></td>
                    <td className="num px-3 text-right font-medium">{money(a.marketValue)}</td>
                    <td className={cn('num px-5 text-right', tone(a.unrealized))}>{money(a.unrealized, { sign: true })}<p className="text-xs">{pct(a.unrealizedPct, { sign: true })}</p></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {/* mobile */}
        <ul className="divide-y divide-line border-t border-line md:hidden">
          {held.map((a) => {
            const as = p.assetById.get(a.assetId)!
            return (
              <li key={a.assetId} className="flex items-center gap-3 px-4 py-3">
                <AssetDot symbol={as.symbol} color={as.color} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{as.symbol}</p>
                  <p className="num text-xs text-muted">{qty(a.state.quantity)}</p><p className="num text-xs text-muted">PM {price(a.state.averagePrice)}</p>
                </div>
                <div className="text-right">
                  <p className="num font-medium">{money(a.marketValue)}</p>
                  <p className={cn('num text-xs', tone(a.unrealized))}>{money(a.unrealized, { sign: true })} · {pct(a.unrealizedPct, { sign: true })}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}

function Kpi({ icon, label, value, cls }: { icon: React.ReactElement; label: string; value: string; cls?: string }) {
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center gap-1.5 text-xs text-muted [&>svg]:size-3.5 [&>svg]:text-brand">{icon}{label}</div>
      <p className={cn('num truncate text-lg font-semibold', cls)}>{value}</p>
    </Card>
  )
}

function Alert({ children }: { children: React.ReactNode }) {
  return <div className="flex items-start gap-2 rounded-xl border border-warn/25 bg-warn/10 px-3 py-2 text-sm text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{children}</span></div>
}
