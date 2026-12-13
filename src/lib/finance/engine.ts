/**
 * Motor financeiro do portfólio.
 *
 * Toda a matemática usa Decimal (decimal.js, 40 dígitos) — nunca `number` — para não
 * acumular erros de arredondamento. Os valores entram e saem como string.
 *
 * Método de custo: CUSTO MÉDIO PONDERADO (o mesmo usado pela Receita Federal para cripto).
 *
 * Regras por tipo de operação (Q = quantidade da operação, F = taxas cobradas no próprio ativo):
 *  - compra:        saldo += Q − F;  custo += total + taxas em R$.          Investido += total + taxas em R$.
 *  - venda:         saldo −= Q + F;  sai custo médio × (Q + F).
 *                   Lucro realizado = (total − taxas em R$) − custo médio × (Q + F).
 *  - deposito:      entrada de ativo que não foi comprada aqui (saldo anterior, recebimento).
 *                   saldo += Q − F;  custo += custo informado + taxas em R$.
 *  - saque:         saída do ativo da carteira sem venda (ex.: enviado a terceiros).
 *                   saldo −= Q + F;  sai custo médio × Q.  Não gera lucro nem prejuízo.
 *  - transferencia: movimentação entre carteiras próprias. Q não muda o saldo; só as taxas.
 *                   saldo −= F;  custo += taxas em R$.
 *
 *  Taxas em transferências e saques são custos da posição: ficam no custo das unidades restantes
 *  (o preço médio sobe), sem virar "prejuízo" isolado. Se a posição zerar, todo custo que sobrar
 *  vira prejuízo realizado — assim nenhum custo é esquecido.
 *  Taxas em vendas entram direto no resultado da venda.
 */
import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN })

export type OperationType = 'compra' | 'venda' | 'deposito' | 'saque' | 'transferencia'
export type FeeKind = 'compra' | 'venda' | 'saque' | 'rede' | 'outra'
export type FeeCurrency = 'BRL' | 'ATIVO'

export interface FeeInput {
  kind: FeeKind
  currency: FeeCurrency
  amount: string
}

export interface OperationInput {
  id: string
  assetId: string
  type: OperationType
  /** Data/hora da operação (ISO). */
  occurredAt: string
  /** Desempate entre operações no mesmo instante (ISO de criação). */
  createdAt?: string
  /** Quantidade do ativo na operação (antes das taxas cobradas no ativo). */
  quantity: string
  /** Cotação em R$ por unidade no momento da operação (opcional em depósitos/saques/transferências). */
  unitPrice?: string | null
  /** Valor total em R$ (compra: valor pago; venda: valor recebido bruto). Se vazio, usa quantidade × cotação. */
  total?: string | null
  /** Custo de aquisição em R$ de um depósito (vazio = quantidade × cotação, ou 0). */
  costBasis?: string | null
  fees: FeeInput[]
}

export interface OperationResult {
  id: string
  assetId: string
  type: OperationType
  occurredAt: string
  quantity: Decimal
  /** Valor bruto da operação em R$ (compra/venda/depósito). */
  grossValue: Decimal
  /** Total de taxas da operação convertido para R$. */
  feesBRL: Decimal
  /** Lucro/prejuízo realizado pela operação (vendas e zeragem de posição). */
  realized: Decimal
  /** Quantidade líquida que entrou (+) ou saiu (−) do saldo. */
  quantityDelta: Decimal
  quantityAfter: Decimal
  costAfter: Decimal
  averagePriceAfter: Decimal
}

export interface FeeTotals {
  total: Decimal
  byKind: Record<FeeKind, Decimal>
}

export interface AssetState {
  assetId: string
  quantity: Decimal
  /** Custo das unidades que ainda estão na carteira. */
  costBasis: Decimal
  averagePrice: Decimal
  /** Todo o capital colocado no ativo (compras + depósitos + taxas pagas em R$). */
  invested: Decimal
  /** Custo das unidades que saíram por saque (capital retirado sem venda). */
  withdrawnCost: Decimal
  realized: Decimal
  /** Total recebido em vendas, já sem taxas em R$. */
  proceeds: Decimal
  fees: FeeTotals
  operations: number
}

export class FinanceError extends Error {
  constructor(message: string, public readonly operationId?: string) {
    super(message)
    this.name = 'FinanceError'
  }
}

const ZERO = new Decimal(0)
export const D = (v: Decimal.Value | null | undefined): Decimal => {
  if (v === null || v === undefined || v === '') return ZERO
  const d = new Decimal(v)
  if (!d.isFinite()) throw new FinanceError(`Valor inválido: ${String(v)}`)
  return d
}

const emptyFees = (): FeeTotals => ({
  total: ZERO,
  byKind: { compra: ZERO, venda: ZERO, saque: ZERO, rede: ZERO, outra: ZERO },
})

export const emptyState = (assetId: string): AssetState => ({
  assetId,
  quantity: ZERO,
  costBasis: ZERO,
  averagePrice: ZERO,
  invested: ZERO,
  withdrawnCost: ZERO,
  realized: ZERO,
  proceeds: ZERO,
  fees: emptyFees(),
  operations: 0,
})

/** Ordem cronológica estável: data, depois criação, depois id. */
export function sortOperations<T extends Pick<OperationInput, 'occurredAt' | 'createdAt' | 'id'>>(ops: T[]): T[] {
  return [...ops].sort((a, b) =>
    a.occurredAt.localeCompare(b.occurredAt)
    || (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
    || a.id.localeCompare(b.id))
}

const label: Record<OperationType, string> = {
  compra: 'compra', venda: 'venda', deposito: 'depósito', saque: 'saque', transferencia: 'transferência',
}

/**
 * Aplica uma operação ao estado do ativo (sem alterar o estado recebido) e devolve o novo estado
 * e o resultado da operação. Lança FinanceError se a operação for impossível (ex.: vender mais do que tem).
 */
export function applyOperation(state: AssetState, op: OperationInput): { state: AssetState; result: OperationResult } {
  const q = D(op.quantity)
  if (q.isNegative()) throw new FinanceError('A quantidade não pode ser negativa.', op.id)
  if (q.isZero() && op.type !== 'transferencia') throw new FinanceError(`A quantidade da ${label[op.type]} deve ser maior que zero.`, op.id)

  const price = op.unitPrice ? D(op.unitPrice) : null
  if (price && price.isNegative()) throw new FinanceError('A cotação não pode ser negativa.', op.id)

  let feeBRL = ZERO
  let feeAsset = ZERO
  for (const f of op.fees) {
    const a = D(f.amount)
    if (a.isNegative()) throw new FinanceError('Uma taxa não pode ser negativa.', op.id)
    if (f.currency === 'BRL') feeBRL = feeBRL.plus(a)
    else feeAsset = feeAsset.plus(a)
  }

  const s: AssetState = { ...state, fees: { total: state.fees.total, byKind: { ...state.fees.byKind } } }
  const avgBefore = s.quantity.isZero() ? ZERO : s.costBasis.div(s.quantity)
  // Taxas cobradas no ativo são convertidas para R$ pela cotação da operação; sem cotação, pelo preço médio.
  const refPrice = price ?? avgBefore
  for (const f of op.fees) {
    const v = f.currency === 'BRL' ? D(f.amount) : D(f.amount).times(refPrice)
    s.fees.byKind[f.kind] = s.fees.byKind[f.kind].plus(v)
    s.fees.total = s.fees.total.plus(v)
  }
  const feesBRL = feeBRL.plus(feeAsset.times(refPrice))

  let gross = ZERO
  let realized = ZERO
  let delta = ZERO

  switch (op.type) {
    case 'compra': {
      gross = op.total ? D(op.total) : price ? q.times(price) : ZERO
      if (gross.lte(0)) throw new FinanceError('Informe o valor total da compra ou a cotação.', op.id)
      if (feeAsset.gt(q)) throw new FinanceError('A taxa no ativo é maior que a quantidade comprada.', op.id)
      delta = q.minus(feeAsset)
      s.quantity = s.quantity.plus(delta)
      s.costBasis = s.costBasis.plus(gross).plus(feeBRL)
      s.invested = s.invested.plus(gross).plus(feeBRL)
      break
    }
    case 'deposito': {
      gross = op.costBasis ? D(op.costBasis) : price ? q.times(price) : ZERO
      if (gross.isNegative()) throw new FinanceError('O custo do depósito não pode ser negativo.', op.id)
      if (feeAsset.gt(q)) throw new FinanceError('A taxa no ativo é maior que a quantidade depositada.', op.id)
      delta = q.minus(feeAsset)
      s.quantity = s.quantity.plus(delta)
      s.costBasis = s.costBasis.plus(gross).plus(feeBRL)
      s.invested = s.invested.plus(gross).plus(feeBRL)
      break
    }
    case 'venda': {
      gross = op.total ? D(op.total) : price ? q.times(price) : ZERO
      if (gross.lte(0)) throw new FinanceError('Informe o valor total da venda ou a cotação.', op.id)
      const out = q.plus(feeAsset)
      if (out.gt(s.quantity)) throw new FinanceError(`Saldo insuficiente para a venda: há ${s.quantity.toString()} e a operação retira ${out.toString()}.`, op.id)
      const costOut = out.eq(s.quantity) ? s.costBasis : avgBefore.times(out)
      const net = gross.minus(feeBRL)
      realized = net.minus(costOut)
      s.proceeds = s.proceeds.plus(net)
      s.quantity = s.quantity.minus(out)
      s.costBasis = s.costBasis.minus(costOut)
      delta = out.neg()
      break
    }
    case 'saque': {
      const out = q.plus(feeAsset)
      if (out.gt(s.quantity)) throw new FinanceError(`Saldo insuficiente para o saque: há ${s.quantity.toString()} e a operação retira ${out.toString()}.`, op.id)
      const costOut = out.eq(s.quantity) ? s.costBasis : avgBefore.times(q)
      gross = price ? q.times(price) : costOut
      s.withdrawnCost = s.withdrawnCost.plus(costOut)
      s.quantity = s.quantity.minus(out)
      s.costBasis = s.costBasis.minus(costOut).plus(feeBRL)
      s.invested = s.invested.plus(feeBRL)
      delta = out.neg()
      break
    }
    case 'transferencia': {
      if (feeAsset.gt(s.quantity)) throw new FinanceError(`Saldo insuficiente para pagar a taxa da transferência: há ${s.quantity.toString()}.`, op.id)
      gross = price ? q.times(price) : ZERO
      s.quantity = s.quantity.minus(feeAsset)
      s.costBasis = s.costBasis.plus(feeBRL)
      s.invested = s.invested.plus(feeBRL)
      delta = feeAsset.neg()
      break
    }
  }

  // Posição zerada: qualquer custo restante (taxas acumuladas) vira resultado realizado.
  if (s.quantity.isZero() && !s.costBasis.isZero()) {
    realized = realized.minus(s.costBasis)
    s.costBasis = ZERO
  }
  s.realized = s.realized.plus(realized)
  s.averagePrice = s.quantity.isZero() ? ZERO : s.costBasis.div(s.quantity)
  s.operations += 1

  return {
    state: s,
    result: {
      id: op.id,
      assetId: op.assetId,
      type: op.type,
      occurredAt: op.occurredAt,
      quantity: q,
      grossValue: gross,
      feesBRL,
      realized,
      quantityDelta: delta,
      quantityAfter: s.quantity,
      costAfter: s.costBasis,
      averagePriceAfter: s.averagePrice,
    },
  }
}

export interface LedgerResult {
  assets: Map<string, AssetState>
  results: OperationResult[]
}

/** Recalcula todo o histórico, em ordem cronológica, ativo por ativo. */
export function computeLedger(operations: OperationInput[]): LedgerResult {
  const assets = new Map<string, AssetState>()
  const results: OperationResult[] = []
  for (const op of sortOperations(operations)) {
    const cur = assets.get(op.assetId) ?? emptyState(op.assetId)
    const { state, result } = applyOperation(cur, op)
    assets.set(op.assetId, state)
    results.push(result)
  }
  return { assets, results }
}

/**
 * Confere se o histórico continua válido com uma operação nova/alterada/removida.
 * Usado antes de salvar: uma compra antiga editada pode tornar uma venda posterior impossível.
 */
export function validateLedger(operations: OperationInput[]): { ok: true } | { ok: false; error: string; operationId?: string } {
  try {
    computeLedger(operations)
    return { ok: true }
  } catch (e) {
    if (e instanceof FinanceError) return { ok: false, error: e.message, operationId: e.operationId }
    throw e
  }
}
