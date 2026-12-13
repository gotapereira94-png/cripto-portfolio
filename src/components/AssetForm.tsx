import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { searchCoins, type CoinHit } from '@/lib/prices'
import { useUpsertAsset, type Asset } from '@/lib/data'
import { Button, Input, Label, Modal } from './ui'

/** Cadastro/edição de ativo. A busca liga o ativo à CoinGecko para ter cotação automática. */
export function AssetForm({ open, onClose, asset, onSaved }: { open: boolean; onClose: () => void; asset?: Asset | null; onSaved?: (id: string) => void }) {
  const save = useUpsertAsset()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<CoinHit[]>([])
  const [searching, setSearching] = useState(false)
  const [searchErr, setSearchErr] = useState<string | null>(null)
  const [symbol, setSymbol] = useState('')
  const [name, setName] = useState('')
  const [cg, setCg] = useState<string>('')

  useEffect(() => {
    if (!open) return
    setSymbol(asset?.symbol ?? ''); setName(asset?.name ?? ''); setCg(asset?.coingecko_id ?? ''); setQ(''); setHits([]); setSearchErr(null)
  }, [open, asset])

  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return }
    const t = setTimeout(async () => {
      setSearching(true); setSearchErr(null)
      try { setHits(await searchCoins(q)) } catch (e) { setSearchErr((e as Error).message) } finally { setSearching(false) }
    }, 400)
    return () => clearTimeout(t)
  }, [q])

  async function submit() {
    if (!/^[A-Za-z0-9]{1,15}$/.test(symbol.trim())) return toast.error('Símbolo inválido (só letras e números, até 15).')
    if (!name.trim()) return toast.error('Informe o nome.')
    try {
      const id = await save.mutateAsync({ id: asset?.id, symbol, name, coingecko_id: cg || null })
      toast.success(asset ? 'Ativo atualizado' : 'Ativo cadastrado')
      onSaved?.(id); onClose()
    } catch (e) { toast.error((e as Error).message) }
  }

  return (
    <Modal open={open} onClose={onClose} title={asset ? 'Editar ativo' : 'Novo ativo'}>
      <div className="space-y-4">
        <div>
          <Label hint="CoinGecko">Buscar moeda</Label>
          <div className="relative">
            <Search className="absolute top-3 left-3 size-4 text-muted" />
            <Input className="pl-9" placeholder="bitcoin, ETH, solana…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          </div>
          {searching && <p className="mt-2 text-xs text-muted">Buscando…</p>}
          {searchErr && <p className="mt-2 text-xs text-warn">{searchErr} Você pode preencher manualmente abaixo.</p>}
          {hits.length > 0 && (
            <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-line">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => { setSymbol(h.symbol); setName(h.name); setCg(h.id); setHits([]); setQ('') }} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-panel-2 cursor-pointer">
                    {h.thumb ? <img src={h.thumb} alt="" className="size-5 rounded-full" /> : <span className="size-5 rounded-full bg-panel-2" />}
                    <span className="font-medium">{h.symbol}</span>
                    <span className="flex-1 truncate text-muted">{h.name}</span>
                    {h.rank && <span className="text-xs text-zinc-500">#{h.rank}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid grid-cols-[1fr_2fr] gap-3">
          <div><Label>Símbolo</Label><Input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} maxLength={15} /></div>
          <div><Label>Nome</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        </div>
        <div>
          <Label hint={cg ? 'cotação automática' : 'sem cotação automática'}>ID na CoinGecko</Label>
          <Input value={cg} onChange={(e) => setCg(e.target.value.trim())} placeholder="ex.: bitcoin" />
          {!cg && <p className="mt-1 text-xs text-muted">Sem ID, a cotação precisa ser informada manualmente em Meus ativos.</p>}
        </div>
        <Button className="w-full" onClick={submit} loading={save.isPending}>Salvar ativo</Button>
      </div>
    </Modal>
  )
}
