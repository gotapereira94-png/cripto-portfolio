/**
 * Cotações em US$ via API pública da CoinGecko (sem chave).
 * Nunca inventa preço: se a API falhar, o app usa a cotação manual ou a última salva, sinalizando que pode estar desatualizada.
 */
import Decimal from 'decimal.js'

const API = 'https://api.coingecko.com/api/v3'
/** Cotação com mais de 30 min é considerada desatualizada. */
export const STALE_MS = 30 * 60 * 1000

export interface LivePrice { price: string; updatedAt: string }

async function get<T>(path: string): Promise<T> {
  const r = await fetch(API + path, { headers: { accept: 'application/json' } })
  if (r.status === 429) throw new Error('Limite de consultas da CoinGecko atingido. Tente de novo em 1 minuto.')
  if (!r.ok) throw new Error(`CoinGecko respondeu ${r.status}`)
  return r.json() as Promise<T>
}

export async function fetchLivePrices(ids: string[]): Promise<Map<string, LivePrice>> {
  const out = new Map<string, LivePrice>()
  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return out
  const data = await get<Record<string, { usd?: number; last_updated_at?: number }>>(
    `/simple/price?ids=${encodeURIComponent(unique.join(','))}&vs_currencies=usd&include_last_updated_at=true&precision=full`,
  )
  for (const id of unique) {
    const v = data[id]
    if (v && typeof v.usd === 'number' && v.usd > 0) {
      out.set(id, { price: new Decimal(v.usd).toFixed(), updatedAt: new Date((v.last_updated_at ?? Date.now() / 1000) * 1000).toISOString() })
    }
  }
  return out
}

export interface CoinHit { id: string; symbol: string; name: string; thumb: string; rank: number | null }
export async function searchCoins(q: string): Promise<CoinHit[]> {
  if (q.trim().length < 2) return []
  const d = await get<{ coins: { id: string; symbol: string; name: string; thumb: string; market_cap_rank: number | null }[] }>(
    `/search?query=${encodeURIComponent(q.trim())}`,
  )
  return d.coins.slice(0, 8).map((c) => ({ id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, thumb: c.thumb, rank: c.market_cap_rank }))
}

/** Fechamento diário em US$ (máx. 365 dias na API pública). Chave = YYYY-MM-DD (UTC). */
export async function fetchDailyHistory(id: string, days: number): Promise<Map<string, Decimal>> {
  const d = await get<{ prices: [number, number][] }>(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${Math.min(Math.max(days, 1), 365)}&interval=daily`)
  const m = new Map<string, Decimal>()
  for (const [ts, p] of d.prices) m.set(new Date(ts).toISOString().slice(0, 10), new Decimal(p))
  return m
}
