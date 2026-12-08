# Viper AI — Projeto para Deploy (Vercel grátis + Supabase grátis, SEM domínio próprio)

> Leia isto antes de tudo, desgraça — é o caminho de verdade, sem pagar nada pra começar.

A Viper AI de verdade precisa de um servidor e um banco de dados. Este projeto é o código pronto para isso. O link final vai ser o subdomínio grátis da Vercel, tipo `https://viper-ai.vercel.app` (o nome exato a Vercel escolhe/mostra na hora — você pode trocar para outro nome grátis disponível).

**Você NÃO precisa pagar:** GitHub, Vercel (plano Hobby) e Supabase (plano Free) são grátis para começar. Só paga depois, se bombar muito e estourar o limite grátis, ou se um dia quiser domínio próprio (não precisa agora).

## O que tem neste projeto

- Next.js 14, App Router, TypeScript, Tailwind — preto profundo + verde esmeralda/neon, sem copiar Snake IA.
- Central de Comando (Início), VIPER Hunter (78 nichos em 9 grupos, país/estado/cidade/bairro com "Não sei", raio, Lead Score 0–100 determinístico), VIPER Leads, VIPER CRM Kanban de 7 etapas, VIPER Studio (4 etapas + gerador de proposta/mensagem), VIPER Sales só consulta, Central de Vendas como ÚNICO lugar de Registrar Venda, Metas (Dia/Semana/Mês + ADICIONAR META dentro do próprio painel), Configurações em abas, Painel do Dono, tela de carregamento, menu de notificações, música ambiente (Web Audio, sem arquivo) e fluxo de primeiro acesso: Carregamento → Planos → Login → plataforma.
- Planos (valores definidos pelo dono em 2026-12-08): Mensal R$ 97/mês, Trimestral R$ 147/trimestre, Anual R$ 997/ano, Vitalício R$ 297 pagamento único. O Vitalício é o melhor valor: custa menos que 1 ano do Anual e nunca é cobrado de novo. Na segunda visita, com plano escolhido e login feito, aparece só o carregamento e a plataforma abre direto.
- Supabase Auth (login/cadastro com e-mail e senha) + tabelas em `supabase/schema.sql`.

## Passo 1 — Crie as contas gratuitas (5 minutos)

1. **GitHub:** https://github.com/signup — crie a conta e confirme o e-mail.
2. **Vercel:** https://vercel.com/signup — entre com a conta do GitHub (botão "Continue with GitHub").
3. **Supabase:** https://supabase.com/dashboard/sign-up — entre com a conta do GitHub também.

## Passo 2 — Suba o código no GitHub

1. No GitHub, clique em **New repository**, nome `viper-ai`, deixe **Public** (ou Private, tanto faz), clique em **Create repository**.
2. Descompacte o `viper-ai-deploy.zip` no notebook.
3. Abra o terminal na pasta do projeto e rode (troque SEU-USUARIO pelo seu usuário do GitHub):
   ```
   git init
   git add .
   git commit -m "Viper AI"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/viper-ai.git
   git push -u origin main
   ```
   Vai pedir login do GitHub — use seu usuário e senha/token.
4. Se preferir sem terminal: no repositório criado, clique em **uploading an existing file** e arraste todos os arquivos da pasta (menos `node_modules` — não existe nessa pasta, não se preocupe).

## Passo 3 — Crie o projeto no Supabase

1. No Supabase, clique em **New project**, escolha um nome (ex.: `viper-ai`), uma senha forte para o banco (anote!) e a região mais perto (ex.: São Paulo / South America).
2. Espere criar. Depois vá em **SQL Editor** (menu lateral) > **New query**.
3. Abra o arquivo `supabase/schema.sql` deste projeto, copie TUDO, cole no SQL Editor e clique em **Run**. Isso cria as tabelas: `profiles`, `leads`, `sales`, `goals`, `sites`, `searches`, `plan_offers`.
4. Vá em **Project Settings** (engrenagem) > **API**. Anote:
   - **Project URL** → é o `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** → é o `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** (secret) → é o `SUPABASE_SERVICE_ROLE_KEY` — **nunca mostre essa chave para ninguém e nunca coloque no código público.**

## Passo 4 — Importe na Vercel (grátis, sem domínio)

1. Na Vercel, clique em **Add New > Project** > **Import** no repositório `viper-ai`.
2. Em **Environment Variables**, adicione as 3 variáveis (cole os valores do Passo 3):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Clique em **Deploy** e espere terminar.
4. O link aparece no topo, tipo `https://viper-ai.vercel.app` — **esse é o link para todo mundo acessar, sem domínio próprio e sem pagar.** Abra no celular e no notebook e teste.

## Passo 5 — Teste

1. Abra o link, clique em **Entrar**, crie uma conta com e-mail e senha.
2. Teste: Hunter (buscar empresas), salvar um lead, avançar no CRM, registrar uma venda na **Central de Vendas**, criar uma meta em **Metas**.
3. Se der erro de login ou de banco, confira as 3 variáveis na Vercel (Settings > Environment Variables) e faça **Redeploy** (Deployments > três pontinhos > Redeploy).

## O que ainda NÃO está ligado de verdade (honestidade)

- **Busca real de empresas:** o Hunter deste projeto mostra empresas de **demonstração local** (nomes gerados a partir do nicho/cidade, com score determinístico). Para empresas reais, precisa de uma chave da **Google Places API** (Google Cloud, tem cota gratuita) e ligar a busca no código em `app/hunter/page.tsx`. Nenhum dado real foi inventado aqui.
- **Login com Google:** só funciona depois de ativar o provedor Google em Supabase > Authentication > Providers > Google (precisa criar credenciais no Google Cloud — grátis). O login com e-mail/senha já funciona.
- **Pagamento real:** **não conectado.** Os planos são Mensal R$ 97/mês, Trimestral R$ 147/trimestre, Anual R$ 997/ano e Vitalício R$ 297 pagamento único (valores definidos pelo dono em 2026-12-08). Escolher um plano na tela de primeiro acesso só regista a escolha — nenhum pagamento é processado no site. Para cobrar de verdade, crie conta no **Stripe** (só cobra comissão quando vender) e ligue o checkout — não invente pagamento nem simule cobrança.
- **Publicação de sites dos clientes:** o Studio cria a prévia do site, mas publicar num domínio real depende da hospedagem configurada. Não é automático neste projeto.

## Se der erro

- "Supabase ainda não configurado" na tela de login → as variáveis não foram coladas na Vercel ou o deploy foi feito antes delas. Cole e faça Redeploy.
- Erro no SQL do Supabase → rode o `schema.sql` de novo; as tabelas usam `if not exists`, então não quebra.
- Build falhou na Vercel → abra o log do deploy, copie o erro e me mande.

## Arquivos importantes

- `README_PT-BR.md` — este guia
- `supabase/schema.sql` — tabelas do banco
- `.env.example` — modelo das variáveis (copie para `.env.local` para rodar no notebook com `npm install` + `npm run dev`)
- `package.json` — scripts: `npm run dev`, `npm run build`, `npm run start`
