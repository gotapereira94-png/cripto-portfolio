import { useEffect, useMemo, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import { supabase } from '@/lib/supabase'
import { computeLedger, validateLedger, type FeeInput, type OperationInput, type OperationType } from './finance/engine'
import { valuePortfolio, type PriceQuote } from './finance/portfolio'
import { fetchLivePrices, STALE_MS } from './prices'

export interface Asset {
  id: string
  symbol: string
  name: string
  coingecko_id: string | null
  color: string | null
  last_price: string | null
  last_price_at: string | null
  manual_price: string | null
  manual_price_at: string | null
}

export interface OperationRow {
  id: string
  asset_id: string
  type: OperationType
  occurred_at: string
  quantity: string
  unit_price: string | null
  total: string | null
  cost_basis: string | null
  exchange: string | null
  from_wallet: string | null
  to_wallet: string | null
  note: string | null
  created_at: string
  operation_fees: FeeInput[]
}

const ASSET_COLS = 'id,symbol,name,coingecko_id,color,last_price:last_price::text,last_price_at,manual_price:manual_price::text,manual_price_at'
const OP_COLS =
  'id,asset_id,type,occurred_at,quantity:quantity::text,unit_price:unit_price::text,total:total::text,cost_basis:cost_basis::text,exchange,from_wallet,to_wallet,note,created_at,operation_fees(kind,currency,amount:amount::text)'

const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

export const useAssets = () =>
  useQuery({ queryKey: ['assets'], queryFn: async () => must(await supabase.from('assets').select(ASSET_COLS).order('symbol')) as unknown as Asset[] })

export const useOperations = () =>
  useQuery({
    queryKey: ['operations'],
    queryFn: async () => must(await supabase.from('operations').select(OP_COLS).order('occurred_at', { ascending: false }).order('created_at', { ascending: false })) as unknown as OperationRow[],
  })

export const useSettings = () =>
  useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const r = must(await supabase.from('settings').select('exit_fee_pct:exit_fee_pct::text').maybeSingle()) as { exit_fee_pct: string } | null
      return { exitFeePct: r?.exit_fee_pct ?? '0' }
    },
  })

export const toInput = (r: OperationRow): OperationInput => ({
  id: r.id, assetId: r.asset_id, type: r.type, occurredAt: r.occurred_at, createdAt: r.created_at,
  quantity: r.quantity, unitPrice: r.unit_price, total: r.total, costBasis: r.cost_basis, fees: r.operation_fees,
})

/** Cotações ao vivo (atualiza a cada 2 min). Salva a última cotação no banco para servir de reserva. */
export function useLivePrices(assets: Asset[] | undefined) {
  const ids = useMemo(() => [...new Set((assets ?? []).map((a) => a.coingecko_id).filter((x): x is string => !!x))].sort(), [assets])
  const q = useQuery({
    queryKey: ['live-prices', ids.join(',')],
    queryFn: () => fetchLivePrices(ids),
    enabled: ids.length > 0,
    refetchInterval: 120_000,
    staleTime: 60_000,
    retry: 1,
  })
  const saved = useRef('')
  useEffect(() => {
    if (!q.data || !assets) return
    const key = q.dataUpdatedAt + ''
    if (saved.current === key) return
    saved.current = key
    for (const a of assets) {
      const p = a.coingecko_id ? q.data.get(a.coingecko_id) : undefined
      if (p) void supabase.from('assets').update({ last_price: p.price, last_price_at: p.updatedAt }).eq('id', a.id)
    }
  }, [q.data, q.dataUpdatedAt, assets])
  return q
}

/** Escolhe a cotação de um ativo: ao vivo > mais recente entre manual e última salva. Nunca inventa. */
export function resolveQuote(a: Asset, live: Map<string, { price: string; updatedAt: string }> | undefined): PriceQuote | null {
  const l = a.coingecko_id ? live?.get(a.coingecko_id) : undefined
  if (l) return { price: l.price, source: 'api', updatedAt: l.updatedAt, stale: Date.now() - new Date(l.updatedAt).getTime() > STALE_MS }
  const manual = a.manual_price ? { price: a.manual_price, at: a.manual_price_at } : null
  const cache = a.last_price ? { price: a.last_price, at: a.last_price_at } : null
  const useManual = manual && (!cache || (manual.at ?? '') >= (cache.at ?? ''))
  if (useManual) return { price: manual.price, source: 'manual', updatedAt: manual.at, stale: true }
  if (cache) return { price: cache.price, source: 'cache', updatedAt: cache.at, stale: true }
  return null
}

/** Tudo que as telas precisam: ativos, operações, resultados do motor e avaliação a preço atual. */
export function usePortfolio() {
  const assets = useAssets()
  const ops = useOperations()
  const settings = useSettings()
  const live = useLivePrices(assets.data)

  const ledger = useMemo(() => {
    if (!ops.data) return null
    try {
      return { ...computeLedger(ops.data.map(toInput)), error: null as string | null }
    } catch (e) {
      return { assets: new Map(), results: [], error: (e as Error).message }
    }
  }, [ops.data])

  const quotes = useMemo(() => {
    const m = new Map<string, PriceQuote>()
    for (const a of assets.data ?? []) {
      const q = resolveQuote(a, live.data)
      if (q) m.set(a.id, q)
    }
    return m
  }, [assets.data, live.data])

  const summary = useMemo(
    () => (ledger ? valuePortfolio(ledger.assets, quotes, settings.data?.exitFeePct ?? '0') : null),
    [ledger, quotes, settings.data],
  )
  const assetById = useMemo(() => new Map((assets.data ?? []).map((a) => [a.id, a])), [assets.data])

  return {
    loading: assets.isLoading || ops.isLoading || settings.isLoading,
    error: assets.error || ops.error || settings.error,
    assets: assets.data ?? [],
    assetById,
    operations: ops.data ?? [],
    ledger,
    quotes,
    summary,
    settings: settings.data ?? { exitFeePct: '0' },
    live,
  }
}

export interface SaveOperationInput {
  id?: string
  asset_id: string
  type: OperationType
  occurred_at: string
  quantity: string
  unit_price: string | null
  total: string | null
  cost_basis: string | null
  exchange: string | null
  from_wallet: string | null
  to_wallet: string | null
  note: string | null
  fees: FeeInput[]
}

/** Valida o histórico inteiro com a operação nova/editada antes de gravar (ex.: impede vender mais do que tinha). */
export function checkWithOperation(all: OperationRow[], op: SaveOperationInput): string | null {
  const id = op.id ?? '__nova__'
  const others = all.filter((o) => o.id !== id).map(toInput)
  const candidate: OperationInput = {
    id, assetId: op.asset_id, type: op.type, occurredAt: op.occurred_at, createdAt: new Date().toISOString(),
    quantity: op.quantity, unitPrice: op.unit_price, total: op.total, costBasis: op.cost_basis, fees: op.fees,
  }
  const r = validateLedger([...others, candidate])
  return r.ok ? null : r.error
}

export function checkWithoutOperation(all: OperationRow[], id: string): string | null {
  const r = validateLedger(all.filter((o) => o.id !== id).map(toInput))
  return r.ok ? null : r.error
}

export function useSaveOperation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (op: SaveOperationInput) => {
      const { fees, ...rest } = op
      const r = await supabase.rpc('save_operation', { p_op: { ...rest, id: op.id ?? '' }, p_fees: fees })
      if (r.error) throw new Error(r.error.message)
      return r.data as string
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operations'] }),
  })
}

export function useDeleteOperation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('operations').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operations'] }),
  })
}

export function useUpsertAsset() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: Partial<Asset> & { symbol: string; name: string }) => {
      const row = { symbol: a.symbol.trim().toUpperCase(), name: a.name.trim(), coingecko_id: a.coingecko_id || null, color: a.color || null }
      const r = a.id
        ? await supabase.from('assets').update(row).eq('id', a.id).select('id').single()
        : await supabase.from('assets').insert(row).select('id').single()
      if (r.error) throw new Error(r.error.code === '23505' ? 'Você já tem um ativo com esse símbolo.' : r.error.message)
      return (r.data as { id: string }).id
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['assets'] }),
  })
}

export function useDeleteAsset() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const r = await supabase.from('assets').delete().eq('id', id)
      if (r.error) throw new Error(r.error.code === '23503' ? 'Esse ativo tem operações. Exclua as operações antes.' : r.error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['assets'] }),
  })
}

export function useSetManualPrice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, price }: { id: string; price: string | null }) =>
      must(await supabase.from('assets').update({ manual_price: price, manual_price_at: price ? new Date().toISOString() : null }).eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['assets'] }),
  })
}

export function useSaveSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (s: { exitFeePct: string }) => {
      const { data: u } = await supabase.auth.getUser()
      return must(await supabase.from('settings').upsert({ user_id: u.user!.id, exit_fee_pct: s.exitFeePct, updated_at: new Date().toISOString() }))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }),
  })
}

export const ZERO = new Decimal(0)
