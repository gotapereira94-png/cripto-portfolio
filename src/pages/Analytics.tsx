import { useMemo, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { usePortfolio } from '@/lib/data'
import { monthlyResults } from '@/lib/finance/portfolio'
import type { FeeKind } from '@/lib/finance/engine'
import { money, pct, tone } from '@/lib/format'
import { Card, CardHeader, Empty, PageTitle, Spinner, colorFor } from '@/components/ui'
import { EvolutionChart, MonthlyBars } from '@/components/charts'
import { cn } from '@/lib/utils'

const FEE_LABEL: Record<FeeKind, string> = { compra: 'Compra', venda: 'Venda', saque: 'Saque', rede: 'Rede (blockchain)', outra: 'Outras' }

export default function Analytics() {
  const p = usePortfolio()
  const [days, setDays] = useState(365)
  const monthly = useMemo(() => monthlyResults(p.ledger?.results ?? []), [p.ledger])

  if (p.loading) return <div className="grid h-[60vh] place-items-center"><Spinner /></div>
  if (!p.operations.length) return (<><PageTitle title="Análises" /><Card><Empty icon={<BarChart3 className="size-6" />} title="Sem dados ainda" text="As análises aparecem depois das primeiras operações." /></Card></>)
  const s = p.summary!

  const feeByKind = (Object.keys(FEE_LABEL) as FeeKind[]).map((k) => ({ k, v: s.assets.reduce((t, a) => t + a.state.fees.byKind[k].toNumber(), 0) })).filter((x) => x.v > 0)
  const feeMax = Math.max(...feeByKind.map((x) => x.v), 1)
  const rows = s.assets.filter((a) => a.state.operations > 0).map((a) => {
    const as = p.assetById.get(a.assetId)!
    const total = a.state.realized.plus(a.unrealized ?? 0)
    return { a, as, total, pctRet: a.state.invested.isZero() ? null : total.div(a.state.invested).times(100) }
  }).sort((x, y) => y.total.toNumber() - x.total.toNumber())
  const realizedMonths = monthly.filter((m) => m.realized !== 0 || m.sold > 0)

  return (
    <div className="anim space-y-4">
      <PageTitle title="Análises" />
      <Card>
        <CardHeader title="Patrimônio × custo" sub="Diferença entre as linhas = lucro não realizado"
          right={<div className="flex rounded-lg border border-line p-0.5 text-xs">{[90, 180, 365].map((d) => <button key={d} onClick={() => setDays(d)} className={cn('rounded-md px-2 py-1 cursor-pointer', days === d ? 'bg-panel-2 text-fg' : 'text-muted')}>{d === 365 ? '1 ano' : `${d}d`}</button>)}</div>} />
        <EvolutionChart assets={p.assets} operations={p.operations} days={days} height={300} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Lucro realizado por mês" sub="Vendas, já descontadas as taxas" /><MonthlyBars data={realizedMonths} /></Card>
        <Card>
          <CardHeader title="Taxas por tipo" sub={`Total ${money(s.fees)}${s.invested.gt(0) ? ` · ${pct(s.fees.div(s.invested).times(100))} do investido` : ''}`} />
          <div className="space-y-3 px-5 pb-5">
            {!feeByKind.length && <p className="text-sm text-muted">Nenhuma taxa registrada.</p>}
            {feeByKind.map(({ k, v }) => (
              <div key={k}>
                <div className="mb-1 flex justify-between text-sm"><span>{FEE_LABEL[k]}</span><span className="num">{money(v)}</span></div>
                <div className="h-1.5 rounded-full bg-panel-2"><div className="h-full rounded-full bg-brand/80 transition-all duration-700" style={{ width: `${(v / feeMax) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Resultado por ativo" sub="Realizado + não realizado, sobre o total investido no ativo" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs text-muted"><tr className="border-y border-line">
              {['Ativo', 'Investido', 'Realizado', 'Não realizado', 'Taxas', 'Resultado total'].map((h, i) => <th key={h} className={cn('px-3 py-2.5 font-medium first:pl-5 last:pr-5', i ? 'text-right' : 'text-left')}>{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map(({ a, as, total, pctRet }) => (
                <tr key={a.assetId} className="border-b border-line/60 last:border-0">
                  <td className="px-3 py-3 pl-5"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: as.color || colorFor(as.symbol) }} />{as.symbol}</span></td>
                  <td className="num px-3 text-right">{money(a.state.invested)}</td>
                  <td className={cn('num px-3 text-right', tone(a.state.realized))}>{money(a.state.realized, { sign: true })}</td>
                  <td className={cn('num px-3 text-right', tone(a.unrealized))}>{a.unrealized ? money(a.unrealized, { sign: true }) : a.state.quantity.gt(0) ? 'sem cotação' : '—'}</td>
                  <td className="num px-3 text-right text-muted">{money(a.state.fees.total)}</td>
                  <td className={cn('num px-3 pr-5 text-right font-medium', tone(total))}>{money(total, { sign: true })}<span className="block text-xs font-normal">{pct(pctRet, { sign: true })}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
