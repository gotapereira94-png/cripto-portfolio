import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Download, Plus, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import Decimal from 'decimal.js'
import { checkWithOperation, toInput as rowToInput, useSaveOperation, usePortfolio, type SaveOperationInput } from '@/lib/data'
import { computeLedger, type FeeCurrency, type FeeKind, type OperationType } from '@/lib/finance/engine'
import { money, parseDecimal, price, qty, toInput, tone } from '@/lib/format'
import { AssetForm } from '@/components/AssetForm'
import { Button, Card, Input, Label, PageTitle, Select, Spinner, Textarea } from '@/components/ui'
import { cn } from '@/lib/utils'

const TYPES: { id: OperationType; label: string; icon: React.ElementType; help: string }[] = [
  { id: 'compra', label: 'Compra', icon: ArrowDownLeft, help: 'Comprou cripto pagando em dólar.' },
  { id: 'venda', label: 'Venda', icon: ArrowUpRight, help: 'Vendeu cripto e recebeu dólar. Gera lucro ou prejuízo realizado.' },
  { id: 'transferencia', label: 'Transferência', icon: ArrowLeftRight, help: 'Moveu entre carteiras/corretoras suas. Não é lucro nem prejuízo; só as taxas contam.' },
  { id: 'deposito', label: 'Depósito', icon: Download, help: 'Cripto que entrou sem compra registrada aqui (ex.: saldo antigo, recebimento). Informe o custo se souber.' },
  { id: 'saque', label: 'Saque', icon: Upload, help: 'Cripto que saiu do seu controle sem venda (ex.: pagamento, presente). Sai pelo custo médio, sem lucro.' },
]
const FEE_KINDS: { id: FeeKind; label: string }[] = [
  { id: 'compra', label: 'Compra' }, { id: 'venda', label: 'Venda' }, { id: 'saque', label: 'Saque' },
  { id: 'rede', label: 'Rede' }, { id: 'outra', label: 'Outra' },
]
type Field = 'quantity' | 'unitPrice' | 'total'
interface FeeRow { kind: FeeKind; currency: FeeCurrency; amount: string }

const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }
const isoToLocal = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }

export default function NewOperation() {
  const { id } = useParams()
  const nav = useNavigate()
  const p = usePortfolio()
  const save = useSaveOperation()
  const editing = id ? p.operations.find((o) => o.id === id) : undefined

  const [type, setType] = useState<OperationType>('compra')
  const [assetId, setAssetId] = useState('')
  const [when, setWhen] = useState(localNow())
  const [vals, setVals] = useState<Record<Field, string>>({ quantity: '', unitPrice: '', total: '' })
  const [edited, setEdited] = useState<Field[]>([])
  const [costBasis, setCostBasis] = useState('')
  const [exchange, setExchange] = useState('')
  const [fromW, setFromW] = useState('')
  const [toW, setToW] = useState('')
  const [note, setNote] = useState('')
  const [fees, setFees] = useState<FeeRow[]>([])
  const [assetModal, setAssetModal] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (loaded || p.loading) return
    if (id && editing) {
      setType(editing.type); setAssetId(editing.asset_id); setWhen(isoToLocal(editing.occurred_at))
      setVals({ quantity: toInput(editing.quantity), unitPrice: toInput(editing.unit_price), total: toInput(editing.total) })
      setEdited(['quantity', 'total'])
      setCostBasis(toInput(editing.cost_basis)); setExchange(editing.exchange ?? ''); setFromW(editing.from_wallet ?? ''); setToW(editing.to_wallet ?? ''); setNote(editing.note ?? '')
      setFees(editing.operation_fees.map((f) => ({ kind: f.kind, currency: f.currency, amount: toInput(f.amount) })))
      setLoaded(true)
    } else if (!id) {
      if (p.assets.length && !assetId) setAssetId(p.assets[0].id)
      setLoaded(true)
    }
  }, [id, editing, p.loading, p.assets, loaded, assetId])

  const priced = type === 'compra' || type === 'venda'

  /** Preenche o terceiro campo a partir dos dois últimos editados. */
  function setField(f: Field, v: string) {
    const next = { ...vals, [f]: v }
    const order = [f, ...edited.filter((x) => x !== f)].slice(0, 2)
    setEdited(order)
    if (priced && order.length === 2) {
      const target = (['quantity', 'unitPrice', 'total'] as Field[]).find((x) => !order.includes(x))!
      const q = parseDecimal(next.quantity), u = parseDecimal(next.unitPrice), t = parseDecimal(next.total)
      try {
        if (target === 'total' && q && u) next.total = toInput(new Decimal(q).times(u).toDecimalPlaces(2))
        if (target === 'unitPrice' && q && t && !new Decimal(q).isZero()) next.unitPrice = toInput(new Decimal(t).div(q).toDecimalPlaces(8))
        if (target === 'quantity' && u && t && !new Decimal(u).isZero()) next.quantity = toInput(new Decimal(t).div(u).toDecimalPlaces(18))
      } catch { /* entrada incompleta */ }
    }
    setVals(next)
  }

  const asset = p.assetById.get(assetId)
  const quote = assetId ? p.quotes.get(assetId) : undefined

  const built = useMemo((): { op: SaveOperationInput | null; error: string | null } => {
    if (!assetId) return { op: null, error: 'Escolha o ativo.' }
    const quantity = parseDecimal(vals.quantity)
    if (quantity == null) return { op: null, error: 'Informe a quantidade.' }
    if (type !== 'transferencia' && new Decimal(quantity).isZero()) return { op: null, error: 'A quantidade precisa ser maior que zero.' }
    const unit = vals.unitPrice ? parseDecimal(vals.unitPrice) : null
    const total = vals.total ? parseDecimal(vals.total) : null
    if ((vals.unitPrice && unit == null) || (vals.total && total == null)) return { op: null, error: 'Valor inválido.' }
    if (priced && total == null && unit == null) return { op: null, error: type === 'compra' ? 'Informe o valor pago ou a cotação.' : 'Informe o valor recebido ou a cotação.' }
    const cb = costBasis ? parseDecimal(costBasis) : null
    if (costBasis && cb == null) return { op: null, error: 'Custo inválido.' }
    const feeRows = []
    for (const f of fees) {
      if (!f.amount.trim()) continue
      const a = parseDecimal(f.amount)
      if (a == null) return { op: null, error: 'Valor de taxa inválido.' }
      feeRows.push({ kind: f.kind, currency: f.currency, amount: a })
    }
    if (!when) return { op: null, error: 'Informe a data.' }
    return {
      error: null,
      op: {
        id: editing?.id, asset_id: assetId, type, occurred_at: new Date(when).toISOString(), quantity,
        unit_price: unit, total: priced ? total : null, cost_basis: type === 'deposito' ? cb : null,
        exchange: exchange || null, from_wallet: type === 'transferencia' ? fromW || null : null,
        to_wallet: type === 'transferencia' || type === 'saque' ? toW || null : null, note: note || null, fees: feeRows,
      },
    }
  }, [assetId, vals, type, priced, costBasis, fees, when, editing, exchange, fromW, toW, note])

  /** Simula o histórico com esta operação para mostrar o efeito antes de salvar. */
  const preview = useMemo(() => {
    if (!built.op) return null
    const err = checkWithOperation(p.operations, built.op)
    if (err) return { error: err }
    const pid = built.op.id ?? '__nova__'
    const others = p.operations.filter((o) => o.id !== pid && o.asset_id === built.op!.asset_id).map(rowToInput)
    const { results, assets } = computeLedger([...others, { id: pid, assetId: built.op.asset_id, type: built.op.type, occurredAt: built.op.occurred_at, createdAt: new Date().toISOString(), quantity: built.op.quantity, unitPrice: built.op.unit_price, total: built.op.total, costBasis: built.op.cost_basis, fees: built.op.fees }])
    const r = results.find((x) => x.id === pid)!
    return { error: null, r, final: assets.get(built.op.asset_id)! }
  }, [built, p.operations])

  async function submit() {
    if (!built.op) return toast.error(built.error)
    if (preview?.error) return toast.error(preview.error)
    try {
      await save.mutateAsync(built.op)
      toast.success(editing ? 'Operação atualizada — resultados recalculados' : 'Operação registrada')
      nav(editing ? '/historico' : '/')
    } catch (e) { toast.error((e as Error).message) }
  }

  if (p.loading || (id && !loaded && !editing)) return <div className="grid h-[60vh] place-items-center">{p.loading ? <Spinner /> : <p className="text-muted">Operação não encontrada.</p>}</div>
  const t = TYPES.find((x) => x.id === type)!

  return (
    <div className="anim mx-auto max-w-3xl">
      <PageTitle title={editing ? 'Editar operação' : 'Nova operação'} sub={editing ? 'Ao salvar, o preço médio e todos os resultados posteriores são recalculados.' : undefined} />

      <div className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TYPES.map(({ id: tid, label, icon: Icon }) => (
          <button key={tid} onClick={() => setType(tid)} className={cn('flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition cursor-pointer', type === tid ? 'border-up/50 bg-up-dim text-up' : 'border-line bg-panel text-muted hover:text-fg')}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>
      <p className="mb-4 text-sm text-muted">{t.help}</p>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Ativo</Label>
              <div className="flex gap-2">
                <Select value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                  {!p.assets.length && <option value="">Cadastre um ativo →</option>}
                  {p.assets.map((a) => <option key={a.id} value={a.id}>{a.symbol} — {a.name}</option>)}
                </Select>
                <Button variant="outline" className="shrink-0 px-3" onClick={() => setAssetModal(true)} aria-label="Novo ativo"><Plus className="size-4" /></Button>
              </div>
            </div>
            <div><Label>Data e hora</Label><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></div>
          </div>

          <div className={cn('grid gap-4', priced ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
            <div>
              <Label hint={asset?.symbol}>Quantidade</Label>
              <Input inputMode="decimal" className="num" placeholder="0,00000000" value={vals.quantity} onChange={(e) => setField('quantity', e.target.value)} />
            </div>
            {(priced || type === 'deposito' || type === 'saque') && (
              <div>
                <Label hint={priced ? undefined : 'opcional'}>Cotação (US$)</Label>
                <Input inputMode="decimal" className="num" placeholder="0,00" value={vals.unitPrice} onChange={(e) => setField('unitPrice', e.target.value)} />
                {quote && <button type="button" onClick={() => setField('unitPrice', toInput(new Decimal(quote.price).toDecimalPlaces(8)))} className="mt-1 block text-left text-xs text-muted hover:text-brand cursor-pointer">Usar atual: {price(quote.price)}</button>}
              </div>
            )}
            {priced && (
              <div>
                <Label>{type === 'compra' ? 'Valor pago (US$)' : 'Valor bruto (US$)'}</Label>
                <Input inputMode="decimal" className="num" placeholder="0,00" value={vals.total} onChange={(e) => setField('total', e.target.value)} />
              </div>
            )}
          </div>
          {priced && <p className="-mt-2 text-xs text-muted">Preencha dois dos três campos; o terceiro é calculado.{type === 'compra' && ' Se a taxa foi cobrada em cripto, informe a quantidade antes da taxa.'}</p>}

          {type === 'deposito' && (
            <div>
              <Label hint="opcional">Custo de aquisição total (US$)</Label>
              <Input inputMode="decimal" className="num" placeholder="Se vazio: quantidade × cotação, ou zero" value={costBasis} onChange={(e) => setCostBasis(e.target.value)} />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {type !== 'transferencia' && <div><Label hint="opcional">Corretora / carteira</Label><Input value={exchange} onChange={(e) => setExchange(e.target.value)} placeholder="Binance, Mercado Bitcoin…" /></div>}
            {type === 'transferencia' && (<>
              <div><Label>De</Label><Input value={fromW} onChange={(e) => setFromW(e.target.value)} placeholder="Binance" /></div>
              <div><Label>Para</Label><Input value={toW} onChange={(e) => setToW(e.target.value)} placeholder="Ledger" /></div>
            </>)}
            {type === 'saque' && <div><Label hint="opcional">Destino</Label><Input value={toW} onChange={(e) => setToW(e.target.value)} /></div>}
          </div>

          {/* Taxas */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label className="mb-0">Taxas</Label>
              <Button variant="ghost" size="sm" onClick={() => setFees([...fees, { kind: type === 'venda' ? 'venda' : type === 'transferencia' ? 'rede' : type === 'saque' ? 'saque' : 'compra', currency: 'BRL', amount: '' }])}><Plus className="size-3.5" />Adicionar taxa</Button>
            </div>
            {!fees.length && <p className="rounded-xl border border-dashed border-line px-3 py-3 text-xs text-muted">Nenhuma taxa. Inclua todas (corretora, saque, rede) para o lucro ser real.</p>}
            <div className="space-y-2">
              {fees.map((f, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1.2fr_1fr_auto]">
                  <Select value={f.kind} onChange={(e) => setFees(fees.map((x, j) => (j === i ? { ...x, kind: e.target.value as FeeKind } : x)))} className="col-span-2 sm:col-span-1">
                    {FEE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                  </Select>
                  <Input inputMode="decimal" className="num" placeholder="0,00" value={f.amount} onChange={(e) => setFees(fees.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                  <Select value={f.currency} onChange={(e) => setFees(fees.map((x, j) => (j === i ? { ...x, currency: e.target.value as FeeCurrency } : x)))} className="row-start-2 sm:row-start-auto">
                    <option value="BRL">em US$</option>
                    <option value="ATIVO">em {asset?.symbol ?? 'cripto'}</option>
                  </Select>
                  <Button variant="ghost" className="row-start-2 px-2.5 sm:row-start-auto" onClick={() => setFees(fees.filter((_, j) => j !== i))} aria-label="Remover taxa"><Trash2 className="size-4" /></Button>
                </div>
              ))}
            </div>
          </div>

          <div><Label hint="opcional">Observações</Label><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </Card>

        {/* Resumo */}
        <div className="space-y-3 lg:sticky lg:top-6 lg:self-start">
          <Card className="p-5">
            <p className="mb-3 text-xs font-medium tracking-wide text-muted uppercase">Resultado</p>
            {!built.op ? <p className="text-sm text-muted">{built.error}</p> : preview?.error ? <p className="text-sm text-down">{preview.error}</p> : preview?.r && (
              <dl className="space-y-2.5 text-sm">
                {preview.r.type === 'compra' && <Row label="Você recebe" value={`${qty(preview.r.quantityDelta)} ${asset?.symbol}`} />}
                {preview.r.type === 'venda' && <Row label="Recebido líquido" value={money(preview.r.grossValue.minus(preview.r.feesBRL))} />}
                {(preview.r.type === 'venda' || preview.r.type === 'compra') && <Row label="Valor bruto" value={money(preview.r.grossValue)} />}
                <Row label="Taxas" value={money(preview.r.feesBRL)} />
                {preview.r.type === 'venda' && <Row label="Lucro / prejuízo" value={money(preview.r.realized, { sign: true })} cls={tone(preview.r.realized)} strong />}
                <div className="my-1 border-t border-line" />
                <Row label="Saldo após" value={`${qty(preview.r.quantityAfter)} ${asset?.symbol}`} />
                <Row label="Preço médio após" value={price(preview.r.averagePriceAfter)} />
                {!preview.final.quantity.eq(preview.r.quantityAfter) && <p className="text-xs text-muted">Saldo hoje (com operações posteriores): {qty(preview.final.quantity)}</p>}
              </dl>
            )}
          </Card>
          <Button className="w-full" onClick={submit} loading={save.isPending} disabled={!built.op || !!preview?.error}>{editing ? 'Salvar alterações' : 'Registrar operação'}</Button>
          <Button variant="ghost" className="w-full" onClick={() => nav(-1)}>Cancelar</Button>
        </div>
      </div>
      <AssetForm open={assetModal} onClose={() => setAssetModal(false)} onSaved={(nid) => setAssetId(nid)} />
    </div>
  )
}

function Row({ label, value, cls, strong }: { label: string; value: string; cls?: string; strong?: boolean }) {
  return <div className="flex items-baseline justify-between gap-3"><dt className="text-muted">{label}</dt><dd className={cn('num text-right', strong && 'font-semibold', cls)}>{value}</dd></div>
}
