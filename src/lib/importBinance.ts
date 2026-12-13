/**
 * Importação de histórico da Binance (CSV ou XLSX).
 *
 * Formatos aceitos:
 *  - Histórico de negociações (Trade History) — antigo e novo
 *  - Histórico de ordens (Order History), só ordens executadas
 *  - Histórico de transações / extrato (Transaction History: UTC_Time, Operation, Coin, Change)
 *
 * Moedas de cotação: stablecoins em dólar (USDT, USDC, FDUSD…) valem US$ 1; BRL é convertido pela cotação
 * do dólar no dia (função de conversão injetada). Pares entre criptos (ex.: ETH/BTC) são ignorados com aviso.
 * Nada é gravado aqui: só gera a lista de operações para revisão.
 */
import Decimal from 'decimal.js'
import type { FeeInput } from './finance/engine'

export const USD_QUOTES = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'USDP', 'DAI', 'USD']
const FIATS = ['BRL', 'EUR', 'USD', 'TRY', 'ARS']
const KNOWN_QUOTES = [...USD_QUOTES, 'BRL', 'EUR', 'TRY', 'BTC', 'ETH', 'BNB', 'JPY', 'ARS']

/** IDs do CoinGecko para criar ativos que ainda não existem. */
export const COINGECKO_IDS: Record<string, { id: string; name: string }> = {
  BTC: { id: 'bitcoin', name: 'Bitcoin' }, ETH: { id: 'ethereum', name: 'Ethereum' }, SOL: { id: 'solana', name: 'Solana' },
  BNB: { id: 'binancecoin', name: 'BNB' }, XRP: { id: 'ripple', name: 'XRP' }, USDT: { id: 'tether', name: 'Tether' },
  USDC: { id: 'usd-coin', name: 'USD Coin' }, ADA: { id: 'cardano', name: 'Cardano' }, DOGE: { id: 'dogecoin', name: 'Dogecoin' },
  TRX: { id: 'tron', name: 'TRON' }, DOT: { id: 'polkadot', name: 'Polkadot' }, LINK: { id: 'chainlink', name: 'Chainlink' },
  AVAX: { id: 'avalanche-2', name: 'Avalanche' }, LTC: { id: 'litecoin', name: 'Litecoin' }, SHIB: { id: 'shiba-inu', name: 'Shiba Inu' },
  PEPE: { id: 'pepe', name: 'Pepe' }, TON: { id: 'the-open-network', name: 'Toncoin' }, SUI: { id: 'sui', name: 'Sui' },
  NEAR: { id: 'near', name: 'NEAR' }, ATOM: { id: 'cosmos', name: 'Cosmos' }, UNI: { id: 'uniswap', name: 'Uniswap' },
  ARB: { id: 'arbitrum', name: 'Arbitrum' }, OP: { id: 'optimism', name: 'Optimism' }, POL: { id: 'polygon-ecosystem-token', name: 'POL' },
  MATIC: { id: 'matic-network', name: 'Polygon' }, BCH: { id: 'bitcoin-cash', name: 'Bitcoin Cash' }, APT: { id: 'aptos', name: 'Aptos' },
  FET: { id: 'fetch-ai', name: 'Fetch.ai' }, RENDER: { id: 'render-token', name: 'Render' }, INJ: { id: 'injective-protocol', name: 'Injective' },
  WIF: { id: 'dogwifcoin', name: 'dogwifhat' }, BONK: { id: 'bonk', name: 'Bonk' }, FDUSD: { id: 'first-digital-usd', name: 'First Digital USD' },
}

export interface ImportedOp {
  key: string
  symbol: string
  type: 'compra' | 'venda'
  occurredAt: string
  quantity: string
  total: string
  unitPrice: string
  fees: FeeInput[]
  quote: string
  note: string
  warnings: string[]
}

export interface ParseResult {
  format: string
  ops: ImportedOp[]
  warnings: string[]
  /** Datas (YYYY-MM-DD) que precisam da cotação BRL→USD. */
  brlDates: string[]
}

/* ---------------- leitura de arquivo ---------------- */

export function parseCSV(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : first.includes('\t') && !first.includes(',') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false }
      else cell += c
    } else if (c === '"') q = true
    else if (c === delim) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

export async function readFile(file: File): Promise<string[][]> {
  if (/\.(xlsx|xls)$/i.test(file.name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' })
    return rows.map((r) => r.map((c) => String(c ?? ''))).filter((r) => r.some((c) => c.trim() !== ''))
  }
  return parseCSV(await file.text())
}

/* ---------------- utilidades ---------------- */

const norm = (h: string) => h.toLowerCase().replace(/[\s_()\-.]/g, '')

/** "1,234.5USDT" → { n: "1234.5", unit: "USDT" } */
export function splitAmount(raw: string): { n: string | null; unit: string } {
  const s = (raw ?? '').trim().replace(/\s/g, '')
  const m = s.match(/^(-?[\d.,]+(?:e-?\d+)?)([A-Za-z][A-Za-z0-9]*)?$/i)
  if (!m) return { n: null, unit: '' }
  let n = m[1]
  if (n.includes(',') && n.includes('.')) n = n.replace(/,/g, '')
  else if (n.includes(',')) n = /,\d{3}(,|$)/.test(n) && !/,\d{1,2}$/.test(n) ? n.replace(/,/g, '') : n.replace(',', '.')
  try { return { n: new Decimal(n).toFixed(), unit: (m[2] ?? '').toUpperCase() } } catch { return { n: null, unit: '' } }
}

/** "2024-03-15 14:22:01" (UTC) ou "24-03-15 14:22:01" → ISO. */
export function utcToIso(raw: string): string | null {
  const s = (raw ?? '').trim()
  let m = s.match(/^(\d{2,4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (m) {
    const y = m[1].length === 2 ? '20' + m[1] : m[1]
    const d = new Date(Date.UTC(+y, +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)))
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/) // dd/mm/aaaa
  if (m) {
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] ?? 0)))
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  return null
}

/** "BTCUSDT" → ["BTC","USDT"]; aceita "BTC/USDT" e "BTC-USDT". */
export function splitPair(pair: string): [string, string] | null {
  const p = pair.trim().toUpperCase()
  const sep = p.match(/^([A-Z0-9]+)[/\-_]([A-Z0-9]+)$/)
  if (sep) return [sep[1], sep[2]]
  for (const q of [...KNOWN_QUOTES].sort((a, b) => b.length - a.length)) if (p.endsWith(q) && p.length > q.length) return [p.slice(0, -q.length), q]
  return null
}

const isUsd = (c: string) => USD_QUOTES.includes(c)
const D = (v: string | number | Decimal) => new Decimal(v)

interface RawTrade { time: string; base: string; quote: string; side: 'buy' | 'sell'; qty: string; total: string; fee?: { amount: string; coin: string }; src: string }

/* ---------------- detecção e parsing ---------------- */

export function parseBinance(rows: string[][]): ParseResult {
  // procura a linha de cabeçalho nas primeiras linhas
  let hIdx = -1, H: string[] = []
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = rows[i].map(norm)
    if ((h.includes('dateutc') || h.includes('utctime') || h.includes('date')) && (h.includes('pair') || h.includes('operation') || h.includes('market'))) { hIdx = i; H = h; break }
  }
  if (hIdx < 0) throw new Error('Não reconheci o arquivo. Use o "Histórico de negociações", "Histórico de ordens" ou o "Histórico de transações" exportado pela Binance.')
  const body = rows.slice(hIdx + 1)
  const col = (...names: string[]) => { for (const n of names) { const i = H.indexOf(n); if (i >= 0) return i } return -1 }
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const warnings: string[] = []
  const trades: RawTrade[] = []
  let format = ''

  if (H.includes('operation') && H.includes('coin') && H.includes('change')) {
    format = 'Histórico de transações'
    trades.push(...fromStatement(body, { time: col('utctime', 'dateutc', 'date'), op: col('operation'), coin: col('coin'), change: col('change'), account: col('account') }, get, warnings))
  } else {
    const iTime = col('dateutc', 'date', 'time', 'utctime')
    const iPair = col('pair', 'market', 'symbol')
    const iSide = col('side', 'type')
    const iBase = col('baseasset'), iQuote = col('quoteasset')
    const iStatus = col('status')
    const isOrders = iStatus >= 0 || H.includes('orderprice') || H.includes('averageprice')
    format = isOrders ? 'Histórico de ordens' : 'Histórico de negociações'
    const iExec = isOrders ? col('executed', 'filled') : col('executed', 'amount', 'quantity', 'filled')
    const iTotal = isOrders ? col('tradingtotal', 'total') : col('total', 'amount')
    const iFee = col('fee'), iFeeCoin = col('feecoin', 'feeasset')
    const iPrice = col('averageprice', 'price')
    if (iTime < 0 || iPair < 0 || iSide < 0 || iExec < 0) throw new Error('O arquivo não tem as colunas esperadas (data, par, lado, quantidade).')
    // no formato antigo, "Amount" é o total e "Executed" a quantidade; no novo, "Amount" é a quantidade e "Total" o total
    const oldStyle = H.includes('executed') && H.includes('amount') && !H.includes('total')
    body.forEach((r, n) => {
      const line = `linha ${hIdx + n + 2}`
      if (isOrders && iStatus >= 0) {
        const st = get(r, iStatus).toUpperCase()
        if (st && !/FILLED|EXECUTAD|PREENCHID/.test(st)) return
        if (/PARTIAL/.test(st)) warnings.push(`${line}: ordem parcialmente executada — importada só a parte executada.`)
      }
      const time = utcToIso(get(r, iTime))
      const sideRaw = get(r, iSide).toUpperCase()
      const side = /BUY|COMPRA/.test(sideRaw) ? 'buy' : /SELL|VENDA/.test(sideRaw) ? 'sell' : null
      let base = iBase >= 0 ? get(r, iBase).toUpperCase() : '', quote = iQuote >= 0 ? get(r, iQuote).toUpperCase() : ''
      if (!base || !quote) { const sp = splitPair(get(r, iPair)); if (sp) [base, quote] = sp }
      const exec = splitAmount(get(r, oldStyle ? col('executed') : iExec))
      let total = splitAmount(get(r, oldStyle ? col('amount') : iTotal))
      if (!total.n && iPrice >= 0 && exec.n) { const pr = splitAmount(get(r, iPrice)); if (pr.n) total = { n: D(pr.n).times(exec.n).toFixed(), unit: quote } }
      if (!time || !side || !base || !quote || !exec.n || !total.n) { warnings.push(`${line}: ignorada (dados incompletos).`); return }
      if (D(exec.n).lte(0)) return
      let fee: RawTrade['fee']
      if (iFee >= 0) {
        const f = splitAmount(get(r, iFee))
        const coin = (iFeeCoin >= 0 ? get(r, iFeeCoin) : f.unit).toUpperCase()
        if (f.n && D(f.n).gt(0) && coin) fee = { amount: f.n, coin }
      }
      trades.push({ time, base, quote, side, qty: exec.n, total: total.n, fee, src: line })
    })
  }

  // monta operações
  const brlDates = new Set<string>()
  const ops: ImportedOp[] = []
  for (const t of trades) {
    if (FIATS.includes(t.base) || isUsd(t.base)) { warnings.push(`${t.src}: ${t.base}/${t.quote} ignorado — troca entre dólar/stablecoin/reais não é operação de cripto.`); continue }
    if (!isUsd(t.quote) && t.quote !== 'BRL') { warnings.push(`${t.src}: par ${t.base}/${t.quote} ignorado — trocas entre criptos não são importadas; registre manualmente.`); continue }
    if (t.quote === 'BRL') brlDates.add(t.time.slice(0, 10))
    const w: string[] = []
    const fees: FeeInput[] = []
    if (t.fee) {
      if (t.fee.coin === t.base) fees.push({ kind: t.side === 'buy' ? 'compra' : 'venda', currency: 'ATIVO', amount: t.fee.amount })
      else if (t.fee.coin === t.quote) fees.push({ kind: t.side === 'buy' ? 'compra' : 'venda', currency: 'BRL', amount: t.fee.amount })
      else w.push(`Taxa de ${t.fee.amount} ${t.fee.coin} não incluída (paga em outra moeda).`)
    }
    const qty = D(t.qty)
    ops.push({
      key: `${t.base}|${t.side}|${t.time}|${qty.toFixed()}`,
      symbol: t.base,
      type: t.side === 'buy' ? 'compra' : 'venda',
      occurredAt: t.time,
      quantity: qty.toFixed(),
      total: t.total,
      unitPrice: D(t.total).div(qty).toDecimalPlaces(10).toFixed(),
      fees,
      quote: t.quote,
      note: `Importado da Binance (${t.base}/${t.quote})`,
      warnings: w,
    })
  }
  ops.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  return { format, ops, warnings, brlDates: [...brlDates].sort() }
}

/** Extrato: agrupa as linhas de um mesmo instante numa negociação. */
function fromStatement(
  body: string[][],
  c: { time: number; op: number; coin: number; change: number; account: number },
  get: (r: string[], i: number) => string,
  warnings: string[],
): RawTrade[] {
  const TRADE = /^(buy|sell|transaction (buy|spend|sold|revenue|fee)|fee|binance convert|large otc trading|small assets exchange bnb)$/i
  const groups = new Map<string, { coin: string; change: Decimal; fee: boolean }[]>()
  let skipped = 0
  for (const r of body) {
    const op = get(r, c.op)
    const acc = get(r, c.account)
    if (acc && !/spot|à vista|a vista/i.test(acc)) continue
    if (!TRADE.test(op)) { if (/deposit|withdraw/i.test(op)) skipped++; continue }
    const time = utcToIso(get(r, c.time))
    const ch = splitAmount(get(r, c.change))
    if (!time || !ch.n) continue
    const g = groups.get(time) ?? []
    g.push({ coin: get(r, c.coin).toUpperCase(), change: D(ch.n), fee: /fee/i.test(op) })
    groups.set(time, g)
  }
  if (skipped) warnings.push(`${skipped} depósito(s)/saque(s) não foram importados — registre como Depósito ou Transferência se forem de cripto.`)
  const out: RawTrade[] = []
  for (const [time, rows] of groups) {
    const sum = new Map<string, Decimal>()
    for (const r of rows.filter((x) => !x.fee)) sum.set(r.coin, (sum.get(r.coin) ?? D(0)).plus(r.change))
    const cash = [...sum.keys()].filter((k) => isUsd(k) || k === 'BRL')
    const cryptos = [...sum.keys()].filter((k) => !cash.includes(k) && !sum.get(k)!.isZero())
    if (cryptos.length !== 1 || cash.length !== 1) { warnings.push(`Extrato ${time.slice(0, 19).replace('T', ' ')}: movimentação não reconhecida como compra/venda simples — ignorada.`); continue }
    const base = cryptos[0], quote = cash[0]
    const qty = sum.get(base)!, money = sum.get(quote)!
    if (qty.isPos() === money.isPos()) { warnings.push(`Extrato ${time.slice(0, 19).replace('T', ' ')}: sinais inconsistentes — ignorada.`); continue }
    const side = qty.isPos() ? 'buy' : 'sell'
    const feeRows = rows.filter((x) => x.fee)
    const feeBase = feeRows.filter((x) => x.coin === base).reduce((s, x) => s.plus(x.change.abs()), D(0))
    const feeQuote = feeRows.filter((x) => x.coin === quote).reduce((s, x) => s.plus(x.change.abs()), D(0))
    const other = feeRows.filter((x) => x.coin !== base && x.coin !== quote)
    // na compra o extrato mostra a quantidade bruta e a taxa à parte; usamos a bruta e a taxa no ativo
    const t: RawTrade = { time, base, quote, side, qty: qty.abs().toFixed(), total: money.abs().toFixed(), src: `Extrato ${time.slice(0, 19).replace('T', ' ')}` }
    if (feeBase.gt(0)) t.fee = { amount: feeBase.toFixed(), coin: base }
    else if (feeQuote.gt(0)) t.fee = { amount: feeQuote.toFixed(), coin: quote }
    else if (other.length) t.fee = { amount: other.reduce((s, x) => s.plus(x.change.abs()), D(0)).toFixed(), coin: other[0].coin }
    out.push(t)
  }
  return out
}

/** Converte operações cotadas em BRL para US$ usando a taxa BRL→USD do dia (rate = quantos US$ vale R$ 1). */
export function convertBrl(ops: ImportedOp[], usdPerBrl: (date: string) => string | null): ImportedOp[] {
  return ops.map((o) => {
    if (o.quote !== 'BRL') return o
    const r = usdPerBrl(o.occurredAt.slice(0, 10))
    if (!r) return { ...o, warnings: [...o.warnings, 'Sem cotação do dólar para esse dia — revise o valor.'] }
    const total = D(o.total).times(r).toDecimalPlaces(10)
    return {
      ...o,
      total: total.toFixed(),
      unitPrice: total.div(o.quantity).toDecimalPlaces(10).toFixed(),
      fees: o.fees.map((f) => (f.currency === 'BRL' ? { ...f, amount: D(f.amount).times(r).toDecimalPlaces(10).toFixed() } : f)),
      note: `${o.note} — convertido de R$ ${D(o.total).toFixed(2)} (US$ ${D(r).toFixed(4)} por R$)`,
    }
  })
}

/** Chave de duplicidade de uma operação já salva. */
export const opKey = (symbol: string, type: string, occurredAt: string, quantity: string) =>
  `${symbol}|${type === 'compra' ? 'buy' : 'sell'}|${new Date(Math.round(new Date(occurredAt).getTime() / 1000) * 1000).toISOString()}|${D(quantity).toFixed()}`
