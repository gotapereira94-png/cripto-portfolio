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

export interface MarketCoin {
  id: string; symbol: string; name: string; image: string
  price: number; change24h: number | null; change7d: number | null
  marketCap: number | null; volume: number | null; high24h: number | null; low24h: number | null
  ath: number | null; athChange: number | null; rank: number | null; sparkline: number[]
}
/** Dados de mercado (US$) dos ativos cadastrados: variação, volume, máx./mín. 24h e gráfico de 7 dias. */
export async function fetchMarkets(ids: string[]): Promise<MarketCoin[]> {
  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return []
  type R = { id: string; symbol: string; name: string; image: string; current_price: number; price_change_percentage_24h_in_currency?: number | null; price_change_percentage_7d_in_currency?: number | null; market_cap: number | null; total_volume: number | null; high_24h: number | null; low_24h: number | null; ath: number | null; ath_change_percentage: number | null; market_cap_rank: number | null; sparkline_in_7d?: { price: number[] } }
  const d = await get<R[]>(`/coins/markets?vs_currency=usd&ids=${encodeURIComponent(unique.join(','))}&sparkline=true&price_change_percentage=24h,7d&precision=full`)
  return d.map((c) => ({
    id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, image: c.image, price: c.current_price,
    change24h: c.price_change_percentage_24h_in_currency ?? null, change7d: c.price_change_percentage_7d_in_currency ?? null,
    marketCap: c.market_cap, volume: c.total_volume, high24h: c.high_24h, low24h: c.low_24h,
    ath: c.ath, athChange: c.ath_change_percentage, rank: c.market_cap_rank, sparkline: c.sparkline_in_7d?.price ?? [],
  }))
}

export interface GlobalMarket { marketCap: number; volume: number; btcDominance: number; ethDominance: number; change24h: number; coins: number }
/** Visão geral do mercado cripto (US$). */
export async function fetchGlobal(): Promise<GlobalMarket> {
  const { data: g } = await get<{ data: { total_market_cap: Record<string, number>; total_volume: Record<string, number>; market_cap_percentage: Record<string, number>; market_cap_change_percentage_24h_usd: number; active_cryptocurrencies: number } }>('/global')
  return { marketCap: g.total_market_cap.usd, volume: g.total_volume.usd, btcDominance: g.market_cap_percentage.btc ?? 0, ethDominance: g.market_cap_percentage.eth ?? 0, change24h: g.market_cap_change_percentage_24h_usd, coins: g.active_cryptocurrencies }
}
