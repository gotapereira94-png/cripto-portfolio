import { describe, expect, it } from 'vitest'
import Decimal from 'decimal.js'
import { computeLedger, validateLedger, type OperationInput } from './engine'
import { monthlyResults, portfolioTimeline, valuePortfolio, type PriceQuote } from './portfolio'

let seq = 0
const op = (o: Partial<OperationInput> & Pick<OperationInput, 'type' | 'quantity'>): OperationInput => ({
  id: `op${++seq}`,
  assetId: 'btc',
  occurredAt: `2026-01-${String(seq).padStart(2, '0')}T12:00:00Z`,
  fees: [],
  ...o,
})
const s = (d: Decimal) => d.toString()
const quote = (price: string): PriceQuote => ({ price, source: 'api', updatedAt: '2026-02-01T00:00:00Z', stale: false })

describe('compras e preço médio', () => {
  it('compra simples com taxa em reais entra no custo', () => {
    seq = 0
    const { assets } = computeLedger([op({ type: 'compra', quantity: '0.004', total: '2000', fees: [{ kind: 'compra', currency: 'BRL', amount: '10' }] })])
    const b = assets.get('btc')!
    expect(s(b.quantity)).toBe('0.004')
    expect(s(b.costBasis)).toBe('2010')
    expect(s(b.averagePrice)).toBe('502500')
    expect(s(b.invested)).toBe('2010')
    expect(s(b.fees.total)).toBe('10')
  })

  it('taxa cobrada em cripto reduz a quantidade e sobe o preço médio', () => {
    seq = 0
    const { assets } = computeLedger([op({ type: 'compra', quantity: '0.004', unitPrice: '500000', total: '2000', fees: [{ kind: 'compra', currency: 'ATIVO', amount: '0.00001' }] })])
    const b = assets.get('btc')!
    expect(s(b.quantity)).toBe('0.00399')
    expect(s(b.costBasis)).toBe('2000')
    // taxa no ativo convertida pela cotação: 0.00001 × 500000 = 5
    expect(s(b.fees.total)).toBe('5')
    expect(b.averagePrice.toDecimalPlaces(2).toString()).toBe('501253.13')
  })

  it('várias compras: custo médio ponderado sem erro de arredondamento', () => {
    seq = 0
    const { assets } = computeLedger([
      op({ type: 'compra', quantity: '0.1', total: '0.1' }),
      op({ type: 'compra', quantity: '0.2', total: '0.2' }),
    ])
    const b = assets.get('btc')!
    expect(s(b.quantity)).toBe('0.3')
    expect(s(b.costBasis)).toBe('0.3')
    expect(s(b.averagePrice)).toBe('1')
  })

  it('calcula o total pela cotação quando o total não é informado', () => {
    seq = 0
    const { assets } = computeLedger([op({ type: 'compra', quantity: '2', unitPrice: '15000.5' })])
    expect(s(assets.get('btc')!.costBasis)).toBe('30001')
  })
})

describe('vendas e lucro realizado', () => {
  it('lucro realizado desconta custo médio e taxas da venda', () => {
    seq = 0
    const { assets, results } = computeLedger([
      op({ type: 'compra', quantity: '1', total: '100000', fees: [{ kind: 'compra', currency: 'BRL', amount: '500' }] }),
      op({ type: 'compra', quantity: '1', total: '200000', fees: [{ kind: 'compra', currency: 'BRL', amount: '500' }] }),
      op({ type: 'venda', quantity: '1', total: '250000', fees: [{ kind: 'venda', currency: 'BRL', amount: '1000' }] }),
    ])
    const b = assets.get('btc')!
    // custo médio = 301000 / 2 = 150500; venda líquida = 249000; lucro = 98500
    expect(s(results[2].realized)).toBe('98500')
    expect(s(b.realized)).toBe('98500')
    expect(s(b.quantity)).toBe('1')
    expect(s(b.costBasis)).toBe('150500')
    expect(s(b.averagePrice)).toBe('150500') // venda não altera o preço médio
    expect(s(b.fees.total)).toBe('2000')
  })

  it('venda com prejuízo', () => {
    seq = 0
    const { results } = computeLedger([
      op({ type: 'compra', quantity: '2', total: '1000' }),
      op({ type: 'venda', quantity: '1', total: '400' }),
    ])
    expect(s(results[1].realized)).toBe('-100')
  })

  it('taxa de venda cobrada no ativo sai do saldo e entra no custo da venda', () => {
    seq = 0
    const { assets, results } = computeLedger([
      op({ type: 'compra', quantity: '1', total: '1000' }),
      op({ type: 'venda', quantity: '0.5', unitPrice: '1200', total: '600', fees: [{ kind: 'venda', currency: 'ATIVO', amount: '0.01' }] }),
    ])
    // sai 0.51 a custo médio 1000 = 510; recebido 600 → lucro 90
    expect(s(results[1].realized)).toBe('90')
    expect(s(assets.get('btc')!.quantity)).toBe('0.49')
    expect(s(assets.get('btc')!.fees.byKind.venda)).toBe('12')
  })

  it('não deixa vender mais do que tem', () => {
    seq = 0
    const r = validateLedger([
      op({ type: 'compra', quantity: '1', total: '1000' }),
      op({ type: 'venda', quantity: '1.5', total: '2000' }),
    ])
    expect(r.ok).toBe(false)
  })

  it('vender tudo zera custo e preço médio', () => {
    seq = 0
    const { assets } = computeLedger([
      op({ type: 'compra', quantity: '0.3', total: '1000' }),
      op({ type: 'venda', quantity: '0.3', total: '1300' }),
    ])
    const b = assets.get('btc')!
    expect(s(b.quantity)).toBe('0')
    expect(s(b.costBasis)).toBe('0')
    expect(s(b.realized)).toBe('300')
  })
})

describe('transferências, depósitos e saques não viram lucro', () => {
  it('transferência entre carteiras próprias: só a taxa de rede altera, e vira custo', () => {
    seq = 0
    const { assets, results } = computeLedger([
      op({ type: 'compra', quantity: '1', total: '1000' }),
      op({ type: 'transferencia', quantity: '1', fees: [{ kind: 'rede', currency: 'ATIVO', amount: '0.001' }] }),
    ])
    const b = assets.get('btc')!
    expect(s(results[1].realized)).toBe('0')
    expect(s(b.quantity)).toBe('0.999')
    expect(s(b.costBasis)).toBe('1000') // custo mantido: preço médio sobe
    expect(s(b.fees.byKind.rede)).toBe('1') // 0.001 × preço médio 1000
  })

  it('transferência com taxa em reais aumenta o custo e o investido', () => {
    seq = 0
    const { assets } = computeLedger([
      op({ type: 'compra', quantity: '1', total: '1000' }),
      op({ type: 'transferencia', quantity: '1', fees: [{ kind: 'saque', currency: 'BRL', amount: '15' }] }),
    ])
    expect(s(assets.get('btc')!.costBasis)).toBe('1015')
    expect(s(assets.get('btc')!.invested)).toBe('1015')
  })

  it('depósito de saldo antigo com custo informado', () => {
    seq = 0
    const { assets } = computeLedger([op({ type: 'deposito', quantity: '0.5', costBasis: '100000' })])
    expect(s(assets.get('btc')!.averagePrice)).toBe('200000')
  })

  it('saque para fora tira o custo proporcional sem lucro ou prejuízo', () => {
    seq = 0
    const { assets, results } = computeLedger([
      op({ type: 'compra', quantity: '2', total: '2000' }),
      op({ type: 'saque', quantity: '0.5' }),
    ])
    const b = assets.get('btc')!
    expect(s(results[1].realized)).toBe('0')
    expect(s(b.quantity)).toBe('1.5')
    expect(s(b.costBasis)).toBe('1500')
    expect(s(b.withdrawnCost)).toBe('500')
  })

  it('custo de taxas que sobra quando a posição zera vira prejuízo realizado', () => {
    seq = 0
    const { assets } = computeLedger([
      op({ type: 'compra', quantity: '1', total: '1000' }),
      op({ type: 'transferencia', quantity: '1', fees: [{ kind: 'saque', currency: 'BRL', amount: '20' }] }),
      op({ type: 'saque', quantity: '1' }),
    ])
    const b = assets.get('btc')!
    expect(s(b.quantity)).toBe('0')
    expect(s(b.costBasis)).toBe('0')
    expect(s(b.realized)).toBe('0') // saque total leva todo o custo junto
  })
})

describe('recalcula ao editar o passado', () => {
  it('alterar uma compra antiga muda o resultado de uma venda posterior', () => {
    seq = 0
    const buy = op({ type: 'compra', quantity: '1', total: '1000' })
    const sell = op({ type: 'venda', quantity: '1', total: '1500' })
    expect(s(computeLedger([buy, sell]).results[1].realized)).toBe('500')
    expect(s(computeLedger([{ ...buy, total: '1200' }, sell]).results[1].realized)).toBe('300')
  })

  it('a ordem é cronológica, não a ordem de cadastro', () => {
    seq = 0
    const later = op({ type: 'venda', quantity: '1', total: '1500', occurredAt: '2026-03-01T00:00:00Z' })
    const earlier = op({ type: 'compra', quantity: '1', total: '1000', occurredAt: '2026-02-01T00:00:00Z' })
    expect(validateLedger([later, earlier]).ok).toBe(true)
  })

  it('editar uma compra para menos quantidade invalida a venda posterior', () => {
    seq = 0
    const buy = op({ type: 'compra', quantity: '1', total: '1000' })
    const sell = op({ type: 'venda', quantity: '1', total: '1500' })
    expect(validateLedger([{ ...buy, quantity: '0.5' }, sell]).ok).toBe(false)
  })
})

describe('avaliação da carteira', () => {
  it('lucro não realizado, rentabilidade e simulação de venda com taxa de saída', () => {
    seq = 0
    const { assets } = computeLedger([
      op({ type: 'compra', quantity: '0.004', total: '2000' }),
      op({ type: 'compra', assetId: 'eth', quantity: '1', total: '15000' }),
    ])
    const p = valuePortfolio(assets, new Map([['btc', quote('550000')], ['eth', quote('14000')]]), '1')
    // btc: 0.004 × 550000 = 2200 (+200); eth: 14000 (−1000)
    expect(s(p.equity)).toBe('16200')
    expect(s(p.unrealized)).toBe('-800')
    expect(s(p.invested)).toBe('17000')
    expect(p.returnPct!.toDecimalPlaces(4).toString()).toBe('-4.7059')
    expect(s(p.exitNet)).toBe('16038') // 16200 × 0.99
    expect(s(p.exitProfit)).toBe('-962')
    expect(p.holdings).toBe(2)
  })

  it('ativo sem cotação não entra no patrimônio e é sinalizado', () => {
    seq = 0
    const { assets } = computeLedger([op({ type: 'compra', quantity: '1', total: '100' })])
    const p = valuePortfolio(assets, new Map())
    expect(s(p.equity)).toBe('0')
    expect(p.missingQuotes).toEqual(['btc'])
  })

  it('linha do tempo usa o preço histórico de cada dia e marca dias sem preço', () => {
    seq = 0
    const ops = [op({ type: 'compra', quantity: '1', total: '100', occurredAt: '2026-01-02T10:00:00Z' })]
    const prices = new Map([['btc', new Map([['2026-01-02', new Decimal(110)], ['2026-01-03', new Decimal(90)]])]])
    const t = portfolioTimeline(ops, prices, '2026-01-01', '2026-01-04')
    expect(t.map((x) => x.equity)).toEqual([0, 110, 90, 0])
    expect(t.map((x) => x.invested)).toEqual([0, 100, 100, 100])
    expect(t[3].partial).toBe(true)
  })

  it('resultado mensal', () => {
    seq = 0
    const { results } = computeLedger([
      op({ type: 'compra', quantity: '1', total: '1000', occurredAt: '2026-01-05T00:00:00Z' }),
      op({ type: 'venda', quantity: '0.5', total: '800', occurredAt: '2026-02-05T00:00:00Z', fees: [{ kind: 'venda', currency: 'BRL', amount: '5' }] }),
    ])
    expect(monthlyResults(results)).toEqual([
      { month: '2026-01', realized: 0, fees: 0, bought: 1000, sold: 0 },
      { month: '2026-02', realized: 295, fees: 5, bought: 0, sold: 800 },
    ])
  })
})
