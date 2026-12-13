# Portfólio Cripto

Sistema web **privado** para controlar uma carteira de criptomoedas com lançamentos manuais.
Não se conecta a corretoras, não pede chaves e não faz operações — tudo é registrado à mão.

**Stack:** React + Vite + TypeScript + Tailwind · Supabase (banco + login) · GitHub Pages · cotações CoinGecko.

## O que faz
- Compras, vendas, transferências entre carteiras próprias, depósitos e saques.
- Taxas separadas (compra, venda, saque, rede, outras), em R$ ou na própria cripto — todas entram nos cálculos.
- Preço médio ponderado, lucro realizado e não realizado, rentabilidade, total de taxas.
- Editar ou excluir uma operação antiga recalcula tudo que vem depois; o app impede salvar algo que deixe saldo negativo.
- Cotação ao vivo em R$ (CoinGecko, a cada 2 min). Se a API cair, usa a última cotação salva ou a manual, **sempre sinalizada** — nunca inventa preço.
- Dashboard, Meus ativos (com simulador de venda líquida), Histórico com filtros, Análises e Configurações (taxa de saída estimada, exportar CSV, trocar senha).

## Onde está a lógica financeira
`src/lib/finance/engine.ts` (motor) e `portfolio.ts` (avaliação/gráficos), com precisão decimal (decimal.js).
Testes: `npm test` (21 casos). Teste do banco: `supabase/tests/01_schema.sql`.

## Configuração (uma vez)
1. **Supabase** → novo projeto → SQL Editor → cole e rode `supabase/schema.sql`.
2. **Authentication → Sign In / Providers → Email**: desative *Allow new users to sign up* (ninguém mais consegue criar conta).
3. **Authentication → Users → Add user**: crie seu usuário (e-mail + senha, marque *Auto confirm*).
4. **GitHub** → repositório → *Settings → Secrets and variables → Actions → Variables*:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = chave **anon/publishable** (nunca a service_role)
5. *Settings → Pages → Source: GitHub Actions*. Cada push na `main` publica o site.

### Rodar localmente
```bash
cp .env.example .env   # preencha
npm install
npm run dev
```

## Privacidade
O código pode ficar público (GitHub Pages grátis exige isso), mas **os dados não**: só quem faz login vê os próprios registros (Row Level Security no banco). A chave publicada no site é a pública do Supabase, feita para isso.
