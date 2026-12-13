/**
 * Avaliação da carteira a preços atuais, simulação de venda e séries para os gráficos.
 * Usa o motor (engine.ts) para o histórico; aqui entram as cotações.
 */
import Decimal from 'decimal.js'
import { D, applyOperation, emptyState, sortOperations, type AssetState, type OperationInput, type OperationResult } from './engine'

export interface PriceQuote {
  /** Cotação em R$ por unidade. */
  price: string
  /** 'api' = cotação automática; 'manual' = digitada; 'cache' = última da API, possivelmente desatualizada. */
  source: 'api' | 'manual' | 'cache'
  updatedAt: string | null
  stale: boolean
}

export interface AssetValuation {
  assetId: string
  state: AssetState
  quote: PriceQuote | null
  marketValue: Decimal | null
  unrealized: Decimal | null
  /** Variação % das unidades em carteira sobre o custo delas. */
  unrealizedPct: Decimal | null
  /** Quanto receberia vendendo tudo agora, descontando a taxa de saída estimada. */
  exitNet: Decimal | null
  exitProfit: Decimal | null
}

export interface PortfolioSummary {
  assets: AssetValuation[]
  /** Valor de mercado das posições com cotação. */
  equity: Decimal
  /** Custo das unidades em carteira. */
  costBasis: Decimal
  /** Capital total colocado (compras, depósitos e taxas pagas em R$). */
  invested: Decimal
  realized: Decimal
  unrealized: Decimal
  /** Resultado total (realizado + não realizado) sobre o capital investido. */
  returnPct: Decimal | null
  fees: Decimal
  /** Ativos com saldo > 0. */
  holdings: number
  /** Ativos com saldo mas sem nenhuma cotação (ficam fora do patrimônio). */
  missingQuotes: string[]
  exitNet: Decimal
  exitProfit: Decimal
}

const ZERO = new Decimal(0)

export function valuePortfolio(
  states: Map<string, AssetState>,
  quotes: Map<string, PriceQuote>,
  exitFeePct: Decimal.Value = 0,
): PortfolioSummary {
  const exitRate = D(exitFeePct).div(100)
  const assets: AssetValuation[] = []
  let equity = ZERO, costBasis = ZERO, invested = ZERO, realized = ZERO, unrealized = ZERO, fees = ZERO
  let exitNet = ZERO, exitProfit = ZERO, holdings = 0
  const missingQuotes: string[] = []

  for (const [assetId, s] of states) {
    const quote = quotes.get(assetId) ?? null
    const hasQty = s.quantity.gt(0)
    let marketValue: Decimal | null = null
    let unr: Decimal | null = null
    let unrPct: Decimal | null = null
    let eNet: Decimal | null = null
    let eProfit: Decimal | null = null
    if (hasQty) holdings += 1
    if (hasQty && quote) {
      marketValue = s.quantity.times(D(quote.price))
      unr = marketValue.minus(s.costBasis)
      unrPct = s.costBasis.isZero() ? null : unr.div(s.costBasis).times(100)
      eNet = marketValue.times(new Decimal(1).minus(exitRate))
      eProfit = eNet.minus(s.costBasis)
      equity = equity.plus(marketValue)
      unrealized = unrealized.plus(unr)
      exitNet = exitNet.plus(eNet)
      exitProfit = exitProfit.plus(eProfit)
    } else if (hasQty) {
      missingQuotes.push(assetId)
    }
    costBasis = costBasis.plus(s.costBasis)
    invested = invested.plus(s.invested)
    realized = realized.plus(s.realized)
    fees = fees.plus(s.fees.total)
    assets.push({ assetId, state: s, quote, marketValue, unrealized: unr, unrealizedPct: unrPct, exitNet: eNet, exitProfit: eProfit })
  }

  const returnPct = invested.isZero() ? null : realized.plus(unrealized).div(invested).times(100)
  return { assets, equity, costBasis, invested, realized, unrealized, returnPct, fees, holdings, missingQuotes, exitNet, exitProfit }
}

/** Série histórica diária: preço de fechamento por dia (YYYY-MM-DD → preço em R$). */
export type DailyPrices = Map<string, Decimal>

export interface TimelinePoint {
  date: string
  /** Valor de mercado no fim do dia (só ativos com preço histórico disponível naquele dia). */
  equity: number
  /** Capital investido acumulado até o dia. */
  invested: number
  /** Custo das unidades em carteira no fim do dia. */
  costBasis: number
  /** Resultado realizado acumulado. */
  realized: number
  /** true se faltou preço histórico de algum ativo com saldo naquele dia. */
  partial: boolean
}

const dayOf = (iso: string) => iso.slice(0, 10)

/** Dias entre duas datas (inclusive), em YYYY-MM-DD, no calendário UTC. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = []
  const d = new Date(from + 'T00:00:00Z')
  const end = new Date(to + 'T00:00:00Z')
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

/**
 * Evolução do patrimônio dia a dia: reaplica as operações em ordem e avalia as posições com o
 * preço histórico de cada dia. Dias sem preço histórico para um ativo com saldo ficam marcados como parciais
 * (não inventamos cotação).
 */
export function portfolioTimeline(
  operations: OperationInput[],
  prices: Map<string, DailyPrices>,
  from: string,
  to: string,
): TimelinePoint[] {
  const ops = sortOperations(operations)
  const states = new Map<string, AssetState>()
  let i = 0
  const points: TimelinePoint[] = []
  for (const day of daysBetween(from, to)) {
    while (i < ops.length && dayOf(ops[i].occurredAt) <= day) {
      const op = ops[i]
      const { state } = applyOperation(states.get(op.assetId) ?? emptyState(op.assetId), op)
      states.set(op.assetId, state)
      i++
    }
    let equity = ZERO, invested = ZERO, cost = ZERO, realized = ZERO
    let partial = false
    for (const [assetId, s] of states) {
      invested = invested.plus(s.invested)
      cost = cost.plus(s.costBasis)
      realized = realized.plus(s.realized)
      if (s.quantity.gt(0)) {
        const p = prices.get(assetId)?.get(day)
        if (p) equity = equity.plus(s.quantity.times(p))
        else partial = true
      }
    }
    points.push({ date: day, equity: equity.toNumber(), invested: invested.toNumber(), costBasis: cost.toNumber(), realized: realized.toNumber(), partial })
  }
  return points
}

export interface MonthlyResult {
  month: string
  realized: number
  fees: number
  bought: number
  sold: number
}

/** Resultado realizado, taxas e volume de compras/vendas por mês. */
export function monthlyResults(results: OperationResult[]): MonthlyResult[] {
  const m = new Map<string, { realized: Decimal; fees: Decimal; bought: Decimal; sold: Decimal }>()
  for (const r of results) {
    const key = r.occurredAt.slice(0, 7)
    const cur = m.get(key) ?? { realized: ZERO, fees: ZERO, bought: ZERO, sold: ZERO }
    cur.realized = cur.realized.plus(r.realized)
    cur.fees = cur.fees.plus(r.feesBRL)
    if (r.type === 'compra') cur.bought = cur.bought.plus(r.grossValue)
    if (r.type === 'venda') cur.sold = cur.sold.plus(r.grossValue)
    m.set(key, cur)
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({
    month, realized: v.realized.toNumber(), fees: v.fees.toNumber(), bought: v.bought.toNumber(), sold: v.sold.toNumber(),
  }))
}
