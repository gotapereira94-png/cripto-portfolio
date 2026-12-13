import { useEffect, useState } from 'react'
import Decimal from 'decimal.js'
import { Download, KeyRound, LogOut, Percent } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/auth/AuthProvider'
import { usePortfolio, useSaveSettings } from '@/lib/data'
import { parseDecimal, toInput } from '@/lib/format'
import { Button, Card, CardHeader, Input, Label, PageTitle } from '@/components/ui'

export default function SettingsPage() {
  const { session } = useAuth()
  const p = usePortfolio()
  const save = useSaveSettings()
  const [fee, setFee] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwLoading, setPwLoading] = useState(false)
  useEffect(() => { setFee(toInput(p.settings.exitFeePct)) }, [p.settings.exitFeePct])

  async function saveFee() {
    const d = parseDecimal(fee || '0')
    if (d == null || new Decimal(d).gte(100)) return toast.error('Percentual inválido')
    try { await save.mutateAsync({ exitFeePct: d }); toast.success('Salvo') } catch (e) { toast.error((e as Error).message) }
  }
  async function changePw() {
    if (pw.length < 8) return toast.error('A senha precisa ter pelo menos 8 caracteres')
    if (pw !== pw2) return toast.error('As senhas não conferem')
    setPwLoading(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setPwLoading(false)
    if (error) toast.error(error.message); else { toast.success('Senha alterada'); setPw(''); setPw2('') }
  }
  function exportCsv() {
    const head = ['data', 'ativo', 'tipo', 'quantidade', 'cotacao_usd', 'total_usd', 'custo_deposito_usd', 'corretora', 'de', 'para', 'taxas', 'observacoes']
    const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const lines = [...p.operations].reverse().map((o) => [
      o.occurred_at, p.assetById.get(o.asset_id)?.symbol, o.type, o.quantity, o.unit_price, o.total, o.cost_basis, o.exchange, o.from_wallet, o.to_wallet,
      o.operation_fees.map((f) => `${f.kind}:${f.amount}${f.currency === 'BRL' ? 'USD' : 'ATIVO'}`).join(' '), o.note,
    ].map(esc).join(';'))
    const blob = new Blob(['﻿' + [head.join(';'), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `operacoes-cripto-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="anim mx-auto max-w-2xl space-y-4">
      <PageTitle title="Configurações" sub={session?.user.email} />
      <Card>
        <CardHeader title={<span className="flex items-center gap-2"><Percent className="size-4 text-muted" />Taxa de saída estimada</span>} sub="Usada em “Se vender tudo agora” e na simulação de venda. Ex.: taxa da corretora ao vender." />
        <div className="flex gap-2 px-5 pb-5"><Input inputMode="decimal" className="num max-w-32" value={fee} onChange={(e) => setFee(e.target.value)} /><span className="self-center text-sm text-muted">%</span><Button onClick={saveFee} loading={save.isPending} className="ml-auto">Salvar</Button></div>
      </Card>
      <Card>
        <CardHeader title={<span className="flex items-center gap-2"><Download className="size-4 text-muted" />Exportar dados</span>} sub="Todas as operações em CSV (abre no Excel)." />
        <div className="px-5 pb-5"><Button variant="outline" onClick={exportCsv} disabled={!p.operations.length}>Baixar CSV</Button></div>
      </Card>
      <Card>
        <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="size-4 text-muted" />Trocar senha</span>} />
        <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
          <div><Label>Nova senha</Label><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
          <div><Label>Repita</Label><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
          <Button variant="outline" onClick={changePw} loading={pwLoading} className="sm:col-span-2 sm:justify-self-start">Alterar senha</Button>
        </div>
      </Card>
      <p className="px-1 text-xs text-muted">Cotações: API pública CoinGecko, atualizadas a cada 2 min. O app não se conecta a corretoras nem guarda chaves — tudo é registrado manualmente.</p>
      <Button variant="ghost" onClick={() => supabase.auth.signOut()}><LogOut className="size-4" />Sair</Button>
    </div>
  )
}
