import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { History as HistoryIcon, Pencil, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { checkWithoutOperation, useDeleteOperation, usePortfolio, type OperationRow } from '@/lib/data'
import { dateBR, money, price, qty, tone } from '@/lib/format'
import { AssetDot, Badge, Button, Card, Empty, Input, Modal, PageTitle, Select, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'

const TYPE_LABEL = { compra: 'Compra', venda: 'Venda', deposito: 'Depósito', saque: 'Saque', transferencia: 'Transferência' } as const
const TYPE_TONE = { compra: 'up', venda: 'down', deposito: 'muted', saque: 'muted', transferencia: 'muted' } as const

export default function HistoryPage() {
  const p = usePortfolio()
  const nav = useNavigate()
  const del = useDeleteOperation()
  const [q, setQ] = useState('')
  const [asset, setAsset] = useState('')
  const [type, setType] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [confirm, setConfirm] = useState<OperationRow | null>(null)

  const results = useMemo(() => new Map((p.ledger?.results ?? []).map((r) => [r.id, r])), [p.ledger])
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return p.operations.filter((o) => {
      const a = p.assetById.get(o.asset_id)
      const day = o.occurred_at.slice(0, 10)
      if (asset && o.asset_id !== asset) return false
      if (type && o.type !== type) return false
      if (from && new Date(o.occurred_at) < new Date(from + 'T00:00')) return false
      if (to && new Date(o.occurred_at) > new Date(to + 'T23:59:59.999')) return false
      if (term && ![a?.symbol, a?.name, o.exchange, o.note, o.from_wallet, o.to_wallet, TYPE_LABEL[o.type], day].some((x) => x?.toLowerCase().includes(term))) return false
      return true
    })
  }, [p.operations, p.assetById, q, asset, type, from, to])

  const totals = useMemo(() => rows.reduce((s, o) => { const r = results.get(o.id); return r ? { fees: s.fees + r.feesBRL.toNumber(), realized: s.realized + r.realized.toNumber() } : s }, { fees: 0, realized: 0 }), [rows, results])

  async function doDelete() {
    if (!confirm) return
    const err = checkWithoutOperation(p.operations, confirm.id)
    if (err) { toast.error('Não dá para excluir: ' + err); return }
    try { await del.mutateAsync(confirm.id); toast.success('Operação excluída — resultados recalculados'); setConfirm(null) } catch (e) { toast.error((e as Error).message) }
  }

  if (p.loading) return <div className="grid h-[60vh] place-items-center"><Spinner /></div>
  const filtered = q || asset || type || from || to

  return (
    <div className="anim">
      <PageTitle title="Histórico" sub={`${p.operations.length} operações registradas`} />
      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <div className="relative"><Search className="absolute top-3 left-3 size-4 text-muted" /><Input className="pl-9" placeholder="Buscar ativo, corretora, nota…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select value={asset} onChange={(e) => setAsset(e.target.value)}><option value="">Todos os ativos</option>{p.assets.map((a) => <option key={a.id} value={a.id}>{a.symbol}</option>)}</Select>
          <Select value={type} onChange={(e) => setType(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" title="De" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" title="Até" />
        </div>
        {filtered && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
            <span>{rows.length} resultado(s)</span>
            <span>Taxas: <span className="num text-fg">{money(totals.fees)}</span></span>
            <span>Resultado realizado: <span className={cn('num', tone(totals.realized))}>{money(totals.realized, { sign: true })}</span></span>
            <button className="ml-auto text-muted hover:text-fg cursor-pointer" onClick={() => { setQ(''); setAsset(''); setType(''); setFrom(''); setTo('') }}>Limpar filtros</button>
          </div>
        )}
      </Card>

      <Card>
        {!rows.length ? <Empty icon={<HistoryIcon className="size-6" />} title={filtered ? 'Nada encontrado' : 'Sem operações'} /> : (<>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  {['Data', 'Ativo', 'Tipo', 'Quantidade', 'Preço', 'Total', 'Taxas', 'Resultado', ''].map((h, i) => <th key={i} className={cn('px-3 py-2.5 font-medium first:pl-5 last:pr-5', i >= 3 ? 'text-right' : 'text-left')}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => {
                  const a = p.assetById.get(o.asset_id); const r = results.get(o.id)
                  return (
                    <tr key={o.id} className="group border-b border-line/60 last:border-0 hover:bg-panel-2/50">
                      <td className="px-3 py-3 pl-5 whitespace-nowrap text-muted">{dateBR(o.occurred_at)}</td>
                      <td className="px-3"><span className="font-medium">{a?.symbol}</span>{o.exchange && <span className="block text-xs text-muted">{o.exchange}</span>}{o.type === 'transferencia' && <span className="block text-xs text-muted">{o.from_wallet ?? '?'} → {o.to_wallet ?? '?'}</span>}</td>
                      <td className="px-3"><Badge tone={TYPE_TONE[o.type]}>{TYPE_LABEL[o.type]}</Badge></td>
                      <td className="num px-3 text-right">{qty(o.quantity)}</td>
                      <td className="num px-3 text-right">{o.unit_price ? price(o.unit_price) : '—'}</td>
                      <td className="num px-3 text-right">{r && (o.type === 'compra' || o.type === 'venda') ? money(r.grossValue) : '—'}</td>
                      <td className="num px-3 text-right text-muted">{r && !r.feesBRL.isZero() ? money(r.feesBRL) : '—'}</td>
                      <td className={cn('num px-3 text-right', r && tone(r.realized))}>{r && o.type === 'venda' ? money(r.realized, { sign: true }) : '—'}</td>
                      <td className="px-3 pr-5 text-right whitespace-nowrap">
                        <button onClick={() => nav(`/editar/${o.id}`)} className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-fg cursor-pointer" aria-label="Editar"><Pencil className="size-4" /></button>
                        <button onClick={() => setConfirm(o)} className="rounded-lg p-1.5 text-muted hover:bg-down-dim hover:text-down cursor-pointer" aria-label="Excluir"><Trash2 className="size-4" /></button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-line lg:hidden">
            {rows.map((o) => {
              const a = p.assetById.get(o.asset_id); const r = results.get(o.id)
              return (
                <li key={o.id} className="flex items-center gap-3 px-4 py-3" onClick={() => nav(`/editar/${o.id}`)}>
                  <AssetDot symbol={a?.symbol ?? '?'} color={a?.color} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm"><span className="font-medium">{a?.symbol}</span><Badge tone={TYPE_TONE[o.type]}>{TYPE_LABEL[o.type]}</Badge></p>
                    <p className="num truncate text-xs text-muted">{dateBR(o.occurred_at)} · {qty(o.quantity)}{r && !r.feesBRL.isZero() && ` · taxa ${money(r.feesBRL)}`}</p>
                  </div>
                  <div className="text-right">
                    <p className="num text-sm">{r && (o.type === 'compra' || o.type === 'venda') ? money(r.grossValue) : '—'}</p>
                    {r && o.type === 'venda' && <p className={cn('num text-xs', tone(r.realized))}>{money(r.realized, { sign: true })}</p>}
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); setConfirm(o) }} className="rounded-lg p-1.5 text-muted cursor-pointer" aria-label="Excluir"><Trash2 className="size-4" /></button>
                </li>
              )
            })}
          </ul>
        </>)}
      </Card>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Excluir operação?">
        {confirm && <p className="mb-4 text-sm text-muted">{TYPE_LABEL[confirm.type]} de {qty(confirm.quantity)} {p.assetById.get(confirm.asset_id)?.symbol} em {dateBR(confirm.occurred_at)}. O preço médio e os resultados posteriores serão recalculados.</p>}
        <div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={() => setConfirm(null)}>Cancelar</Button><Button variant="danger" className="flex-1" onClick={doDelete} loading={del.isPending}>Excluir</Button></div>
      </Modal>
    </div>
  )
}
