import { useState } from 'react'
import Decimal from 'decimal.js'
import { Calculator, Pencil, Plus, Tag, Trash2, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { useDeleteAsset, usePortfolio, useSetManualPrice, type Asset } from '@/lib/data'
import type { AssetValuation } from '@/lib/finance/portfolio'
import { ago, money, parseDecimal, pct, price, qty, toInput, tone } from '@/lib/format'
import { AssetForm } from '@/components/AssetForm'
import { QuoteBadge } from '@/components/QuoteBadge'
import { AssetDot, Button, Card, Empty, Input, Label, Modal, PageTitle, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'

export default function Assets() {
  const p = usePortfolio()
  const [form, setForm] = useState<{ open: boolean; asset?: Asset | null }>({ open: false })
  const [manual, setManual] = useState<Asset | null>(null)
  const [sim, setSim] = useState<{ asset: Asset; v: AssetValuation } | null>(null)
  const del = useDeleteAsset()

  if (p.loading) return <div className="grid h-[60vh] place-items-center"><Spinner /></div>
  const byId = new Map(p.summary!.assets.map((v) => [v.assetId, v]))
  const list = [...p.assets].sort((a, b) => (byId.get(b.id)?.marketValue?.toNumber() ?? -1) - (byId.get(a.id)?.marketValue?.toNumber() ?? -1))

  return (
    <div className="anim">
      <PageTitle title="Meus ativos" right={<Button variant="outline" size="sm" onClick={() => setForm({ open: true, asset: null })}><Plus className="size-4" />Novo ativo</Button>} />
      {!list.length ? <Card><Empty icon={<Wallet className="size-6" />} title="Nenhum ativo" text="Cadastre BTC, ETH, SOL ou qualquer outro." action={<Button onClick={() => setForm({ open: true, asset: null })}><Plus className="size-4" />Novo ativo</Button>} /></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((a) => {
            const v = byId.get(a.id); const s = v?.state; const quote = p.quotes.get(a.id)
            return (
              <Card key={a.id} className="p-5">
                <div className="mb-4 flex items-start gap-3">
                  <AssetDot symbol={a.symbol} color={a.color} />
                  <div className="min-w-0 flex-1"><p className="font-semibold">{a.symbol}</p><p className="truncate text-xs text-muted">{a.name}</p></div>
                  <div className="text-right"><p className="num text-sm">{quote ? price(quote.price) : '—'}</p><QuoteBadge quote={quote} /></div>
                </div>
                {s && s.operations > 0 ? (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                    <Stat label="Quantidade" value={qty(s.quantity)} />
                    <Stat label="Preço médio" value={s.quantity.gt(0) ? price(s.averagePrice) : '—'} />
                    <Stat label="Custo da posição" value={money(s.costBasis)} />
                    <Stat label="Valor atual" value={money(v?.marketValue)} />
                    <Stat label="Não realizado" value={v?.unrealized ? `${money(v.unrealized, { sign: true })} (${pct(v.unrealizedPct, { sign: true })})` : '—'} cls={tone(v?.unrealized)} />
                    <Stat label="Realizado" value={money(s.realized, { sign: true })} cls={tone(s.realized)} />
                    <Stat label="Total investido" value={money(s.invested)} />
                    <Stat label="Taxas pagas" value={money(s.fees.total)} />
                  </dl>
                ) : <p className="text-sm text-muted">Sem operações.</p>}
                {a.manual_price && <p className="mt-3 text-xs text-warn">Cotação manual: {price(a.manual_price)} ({ago(a.manual_price_at)})</p>}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  {s && s.quantity.gt(0) && <Button variant="outline" size="sm" onClick={() => v && setSim({ asset: a, v })}><Calculator className="size-3.5" />Simular venda</Button>}
                  <Button variant="ghost" size="sm" onClick={() => setManual(a)}><Tag className="size-3.5" />Cotação manual</Button>
                  <Button variant="ghost" size="sm" onClick={() => setForm({ open: true, asset: a })}><Pencil className="size-3.5" />Editar</Button>
                  {!s?.operations && <Button variant="ghost" size="sm" onClick={async () => { try { await del.mutateAsync(a.id); toast.success('Ativo removido') } catch (e) { toast.error((e as Error).message) } }}><Trash2 className="size-3.5" />Excluir</Button>}
                </div>
              </Card>
            )
          })}
        </div>
      )}
      <AssetForm open={form.open} asset={form.asset} onClose={() => setForm({ open: false })} />
      <ManualPrice asset={manual} onClose={() => setManual(null)} />
      <SaleSimulator sim={sim} exitFeePct={p.settings.exitFeePct} onClose={() => setSim(null)} />
    </div>
  )
}

function Stat({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className={cn('num truncate', cls)}>{value}</dd></div>
}

function ManualPrice({ asset, onClose }: { asset: Asset | null; onClose: () => void }) {
  const set = useSetManualPrice()
  const [v, setV] = useState('')
  const open = !!asset
  return (
    <Modal open={open} onClose={onClose} title={`Cotação manual — ${asset?.symbol ?? ''}`}>
      <p className="mb-4 text-sm text-muted">Usada quando a cotação automática não está disponível (ou o ativo não tem ID na CoinGecko). Aparece marcada como manual.</p>
      <Label>Preço em US$ por unidade</Label>
      <Input autoFocus inputMode="decimal" className="num" placeholder={asset?.manual_price ? toInput(asset.manual_price) : '0,00'} value={v} onChange={(e) => setV(e.target.value)} />
      <div className="mt-4 flex gap-2">
        {asset?.manual_price && <Button variant="outline" className="flex-1" onClick={async () => { await set.mutateAsync({ id: asset.id, price: null }); toast.success('Cotação manual removida'); setV(''); onClose() }}>Remover</Button>}
        <Button className="flex-1" loading={set.isPending} onClick={async () => {
          const d = parseDecimal(v)
          if (!d || new Decimal(d).lte(0)) return toast.error('Preço inválido')
          try { await set.mutateAsync({ id: asset!.id, price: d }); toast.success('Cotação manual salva'); setV(''); onClose() } catch (e) { toast.error((e as Error).message) }
        }}>Salvar</Button>
      </div>
    </Modal>
  )
}

function SaleSimulator({ sim, exitFeePct, onClose }: { sim: { asset: Asset; v: AssetValuation } | null; exitFeePct: string; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [pr, setPr] = useState('')
  const [fee, setFee] = useState('')
  const [fixedFee, setFixedFee] = useState('')
  const s = sim?.v.state
  const qd = parseDecimal(q || (s ? toInput(s.quantity) : '')); const pd = parseDecimal(pr || (sim?.v.quote ? toInput(sim.v.quote.price) : ''))
  const fd = parseDecimal(fee || toInput(exitFeePct)) ?? '0'; const ff = parseDecimal(fixedFee) ?? '0'
  let res: { gross: Decimal; fees: Decimal; net: Decimal; cost: Decimal; profit: Decimal } | null = null
  let err: string | null = null
  if (s && qd && pd) {
    const qq = new Decimal(qd)
    if (qq.gt(s.quantity)) err = 'Quantidade maior que o saldo.'
    else {
      const gross = qq.times(pd); const fees = gross.times(fd).div(100).plus(ff); const net = gross.minus(fees)
      const cost = qq.eq(s.quantity) ? s.costBasis : s.averagePrice.times(qq)
      res = { gross, fees, net, cost, profit: net.minus(cost) }
    }
  }
  return (
    <Modal open={!!sim} onClose={() => { setQ(''); setPr(''); setFee(''); setFixedFee(''); onClose() }} title={`Simular venda — ${sim?.asset.symbol ?? ''}`}>
      {s && (<div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div><Label hint={`saldo ${qty(s.quantity)}`}>Quantidade</Label><Input inputMode="decimal" className="num" placeholder={toInput(s.quantity)} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div><Label>Preço (US$)</Label><Input inputMode="decimal" className="num" placeholder={sim?.v.quote ? toInput(new Decimal(sim.v.quote.price).toDecimalPlaces(2)) : 'informe'} value={pr} onChange={(e) => setPr(e.target.value)} /></div>
          <div><Label>Taxa de saída (%)</Label><Input inputMode="decimal" className="num" placeholder={toInput(exitFeePct)} value={fee} onChange={(e) => setFee(e.target.value)} /></div>
          <div><Label hint="saque etc.">Taxa fixa (US$)</Label><Input inputMode="decimal" className="num" placeholder="0,00" value={fixedFee} onChange={(e) => setFixedFee(e.target.value)} /></div>
        </div>
        {err && <p className="text-sm text-down">{err}</p>}
        {!pd && <p className="text-sm text-warn">Sem cotação: informe o preço.</p>}
        {res && (
          <dl className="space-y-2 rounded-xl border border-line bg-panel-2 p-4 text-sm">
            <SRow l="Valor bruto" v={money(res.gross)} />
            <SRow l="Taxas estimadas" v={'− ' + money(res.fees)} />
            <SRow l="Você recebe" v={money(res.net)} strong />
            <SRow l="Custo (preço médio)" v={'− ' + money(res.cost)} />
            <div className="border-t border-line pt-2"><SRow l="Lucro líquido" v={`${money(res.profit, { sign: true })}${res.cost.gt(0) ? ` (${pct(res.profit.div(res.cost).times(100), { sign: true })})` : ''}`} cls={tone(res.profit)} strong /></div>
          </dl>
        )}
        <p className="text-xs text-muted">Simulação apenas — nada é registrado.</p>
      </div>)}
    </Modal>
  )
}
function SRow({ l, v, cls, strong }: { l: string; v: string; cls?: string; strong?: boolean }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted">{l}</dt><dd className={cn('num', strong && 'font-semibold', cls)}>{v}</dd></div>
}
