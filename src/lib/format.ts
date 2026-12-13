import Decimal from 'decimal.js'

type N = Decimal | number | string | null | undefined
const toNum = (v: N) => (v == null ? null : v instanceof Decimal ? v.toNumber() : Number(v))

const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' })
export function money(v: N, opts: { sign?: boolean } = {}) {
  const n = toNum(v)
  if (n == null || Number.isNaN(n)) return '—'
  const s = usd.format(Math.abs(n) < 0.005 ? 0 : n)
  return opts.sign && n > 0.004 ? '+' + s : s
}
/** Preço unitário: mais casas para ativos baratos. */
export function price(v: N) {
  const n = toNum(v)
  if (n == null || Number.isNaN(n)) return '—'
  const digits = n !== 0 && Math.abs(n) < 1 ? 6 : n !== 0 && Math.abs(n) < 100 ? 4 : 2
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: digits }).format(n)
}
/** Quantidade de cripto: mostra até 8 casas, sem zeros à direita. */
export function qty(v: N, max = 8) {
  if (v == null) return '—'
  const d = new Decimal(v instanceof Decimal ? v : String(v))
  const fixed = d.toDecimalPlaces(max, Decimal.ROUND_DOWN)
  const [i, f] = fixed.toFixed().split('.')
  const int = new Intl.NumberFormat('pt-BR').format(BigInt(i.replace('-', ''))) 
  return (d.isNeg() ? '-' : '') + int + (f ? ',' + f : '')
}
export function pct(v: N, opts: { sign?: boolean } = {}) {
  const n = toNum(v)
  if (n == null || Number.isNaN(n)) return '—'
  const s = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + '%'
  return opts.sign && n > 0.004 ? '+' + s : s
}
export const tone = (v: N) => {
  const n = toNum(v)
  return n == null || Math.abs(n) < 0.005 ? 'text-fg' : n > 0 ? 'text-up' : 'text-down'
}
export function dateBR(iso: string, withTime = false) {
  const d = new Date(iso)
  return d.toLocaleDateString('pt-BR', withTime ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' })
}
export function ago(iso: string | null | undefined) {
  if (!iso) return 'nunca'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'agora'
  if (s < 3600) return `há ${Math.floor(s / 60)} min`
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`
  return dateBR(iso, true)
}
/** Converte o que o usuário digitou ("1.234,56" ou "1234.56") em string decimal ("1234.56"); null se inválido. */
export function parseDecimal(input: string): string | null {
  let s = input.trim().replace(/\s|US\$|R\$|\$/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null
  try { return new Decimal(s).toFixed() } catch { return null }
}
/** Decimal → texto para campo de formulário (vírgula decimal, sem separador de milhar). */
export const toInput = (v: Decimal | string | null | undefined) =>
  v == null || v === '' ? '' : new Decimal(v).toFixed().replace('.', ',')
