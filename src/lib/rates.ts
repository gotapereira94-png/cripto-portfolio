/**
 * Cotação dólar ↔ real.
 * Fonte principal: Frankfurter (taxas de referência do Banco Central Europeu, dias úteis). Reserva: CoinGecko (USDT em R$).
 */
import { useQuery } from '@tanstack/react-query'

const FX = 'https://api.frankfurter.app'

/** Quantos reais vale US$ 1 hoje. */
export async function fetchUsdBrl(): Promise<{ rate: number; date: string; source: string }> {
  try {
    const r = await fetch(`${FX}/latest?from=USD&to=BRL`)
    if (!r.ok) throw new Error(String(r.status))
    const d = (await r.json()) as { date: string; rates: { BRL: number } }
    if (d.rates?.BRL > 0) return { rate: d.rates.BRL, date: d.date, source: 'BCE' }
    throw new Error('sem cotação')
  } catch {
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=brl')
    if (!r.ok) throw new Error('Cotação do dólar indisponível agora.')
    const d = (await r.json()) as { tether?: { brl?: number } }
    if (!d.tether?.brl) throw new Error('Cotação do dólar indisponível agora.')
    return { rate: d.tether.brl, date: new Date().toISOString().slice(0, 10), source: 'USDT' }
  }
}

export function useUsdBrl() {
  return useQuery({ queryKey: ['usd-brl'], queryFn: fetchUsdBrl, staleTime: 30 * 60_000, refetchInterval: 60 * 60_000, retry: 1 })
}

/**
 * Série diária BRL→USD (quantos US$ vale R$ 1) entre duas datas. Fins de semana e feriados usam o último dia útil anterior.
 */
export async function fetchBrlToUsd(dates: string[]): Promise<(date: string) => string | null> {
  if (!dates.length) return () => null
  const sorted = [...dates].sort()
  const start = new Date(sorted[0] + 'T00:00:00Z'); start.setUTCDate(start.getUTCDate() - 7)
  const r = await fetch(`${FX}/${start.toISOString().slice(0, 10)}..${sorted[sorted.length - 1]}?from=BRL&to=USD`)
  if (!r.ok) throw new Error('Não consegui buscar a cotação histórica do dólar.')
  const d = (await r.json()) as { rates: Record<string, { USD: number }> }
  const days = Object.keys(d.rates).sort()
  return (date: string) => {
    let pick: string | null = null
    for (const k of days) { if (k <= date) pick = k; else break }
    return pick ? String(d.rates[pick].USD) : null
  }
}
