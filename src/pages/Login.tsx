import { useState, type FormEvent } from 'react'
import { LineChart, Lock } from 'lucide-react'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { Button, Card, Input, Label } from '@/components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setLoading(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setLoading(false)
    if (error) setError(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message)
  }

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <div className="anim w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-brand text-black"><LineChart className="size-6" /></div>
          <h1 className="text-2xl font-semibold tracking-tight">Portfólio <span className="text-brand">Cripto</span></h1>
          <p className="mt-1 text-sm text-muted">Acesso privado</p>
        </div>
        <Card className="p-5">
          {!supabaseConfigured ? (
            <p className="text-sm text-warn">O app ainda não está ligado ao banco de dados (faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY).</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label>E-mail</Label>
                <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label>Senha</Label>
                <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {error && <p className="text-sm text-down">{error}</p>}
              <Button type="submit" className="w-full" loading={loading}><Lock className="size-4" /> Entrar</Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  )
}
