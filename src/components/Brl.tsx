import type Decimal from 'decimal.js'
import { useUsdBrl } from '@/lib/rates'
import { brl } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Mostra o equivalente em reais de um valor em dólar ("≈ R$ 1.234,56"). Some se a cotação não carregar. */
export function Brl({ usd, className }: { usd: Decimal | number | null | undefined; className?: string }) {
  const r = useUsdBrl()
  if (usd == null || !r.data) return null
  const n = typeof usd === 'number' ? usd : usd.toNumber()
  return <p className={cn('num text-xs text-muted', className)}>≈ {brl(n * r.data.rate)}</p>
}

/** "US$ 1 = R$ 5,42" */
export function UsdRate({ className }: { className?: string }) {
  const r = useUsdBrl()
  if (!r.data) return null
  return <span className={cn('num', className)} title={`Fonte: ${r.data.source === 'BCE' ? 'Banco Central Europeu' : 'USDT na CoinGecko'} · ${r.data.date.split('-').reverse().join('/')}`}>US$ 1 = {r.data.rate.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
}
