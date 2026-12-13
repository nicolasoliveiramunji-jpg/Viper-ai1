# AURORA AI — Projeto para Deploy (Vercel grátis + Supabase grátis, SEM domínio próprio)

> Leia isto antes de tudo, desgraça — é o caminho de verdade, sem pagar nada pra começar.

A AURORA AI de verdade precisa de um servidor e um banco de dados. Este projeto é o código pronto para isso. O link final vai ser o subdomínio grátis da Vercel, tipo `https://viper-ai.vercel.app` (o nome exato a Vercel escolhe/mostra na hora — você pode trocar para outro nome grátis disponível).

**Você NÃO precisa pagar:** GitHub, Vercel (plano Hobby) e Supabase (plano Free) são grátis para começar. Só paga depois, se bombar muito e estourar o limite grátis, ou se um dia quiser domínio próprio (não precisa agora).

## Novidades desta versão (visual + dados reais)

- **REFORMA PREMIUM (2026-12-09):** design system elevado — hierarquia tipográfica com eyebrow e texto em gradiente, cards premium com borda em gradiente, contadores animados, microinterações (brilho varrendo os botões, hover com elevação), arte local em SVG (`public/viper-hero.svg`, sem imagem externa), marca AURORA unificada (componente `ViperMark`) no menu, splash e login, busca de módulos funcional na TopBar, ícones SVG no menu lateral e cartão de plano com vencimento.
- **Central de Comando:** hero com arte, estatísticas animadas, seção "Oportunidades em destaque" (top 3 leads salvos por Lead Score, com WhatsApp direto) e atividade recente com indicador "tempo real".
- **Hunter:** atalhos de nichos populares e faixa "Top oportunidades desta busca" (top 3 por Lead Score, com salvar e WhatsApp). Os resultados continuam sendo **demonstração** (não são empresas reais).
- **Leads:** resumo (salvos/excelentes/boas), filtro por classe de score e **detalhe do lead em modal** (anel de score, motivos do score, contatos, etapa e ações).
- **CRM:** resumo do funil com distribuição por etapa e **taxa de fechamento** real (clientes conquistados ÷ finalizados).
- **Central de Vendas:** métodos de pagamento em pills e **ticket médio** real. **Sales:** gráfico de faturamento de 14 dias.
- **Metas:** resumo de **progresso geral** (média das metas definidas). **Studio:** modelos de texto prontos (Acolhimento, Promoção, Premium) que preenchem título, sobre e serviços.
- **Dados na sua conta:** leads, vendas, metas e buscas agora são salvos nas tabelas do Supabase (`leads`, `sales`, `goals`, `searches`), com acesso só do dono dos dados. Sem login/Supabase, continua funcionando em modo demonstração no navegador. Dados que já estavam salvos no navegador sobem para a conta automaticamente, uma única vez.
- **Hunter:** cards com anel de Lead Score, WhatsApp e telefone em destaque, filtros, ordenação e 78 nichos em 9 grupos. Os resultados continuam sendo **demonstração** (não são empresas reais).
- **Central de Comando:** gráfico de faturamento (14 dias) e atividade recente com os dados reais da conta.
- **Metas:** anéis do dia, da semana e do mês; o formulário de nova meta abre dentro da própria tela.
- **CRM:** funil de 7 etapas com arrastar e soltar (mouse e toque) e seletor de etapa como alternativa.
- **Configurações em abas** (perfil, aparência, notificações, segurança, dispositivos, assinatura e preferências) e **Studio** com etapas, prévia no computador/celular e download do site em HTML.

## O que tem neste projeto

- Next.js 14, App Router, TypeScript, Tailwind — preto profundo + verde esmeralda/neon, sem copiar Snake IA.
- Central de Comando (Início), AURORA Hunter (78 nichos em 9 grupos, país/estado/cidade/bairro com "Não sei", raio, Lead Score 0–100 determinístico), AURORA Leads, AURORA CRM Kanban de 7 etapas, AURORA Studio (4 etapas + gerador de proposta/mensagem), AURORA Sales só consulta, Central de Vendas como ÚNICO lugar de Registrar Venda, Metas (Dia/Semana/Mês + ADICIONAR META dentro do próprio painel), Configurações em abas, Painel do Dono (gestão de usuários, aprovação, bloqueio, planos e auditoria — ver seção "Evolução profissional"), tela de carregamento, menu de notificações, música ambiente (Web Audio, sem arquivo) e fluxo de entrada: Carregamento → Login → plataforma (a tela de planos na entrada foi removida — ver abaixo).
- Planos (valores definidos pelo dono em 2026-12-08): Mensal R$ 97/mês, Trimestral R$ 147/trimestre, Anual R$ 997/ano, Vitalício R$ 297 pagamento único. O Vitalício é o melhor valor: custa menos que 1 ano do Anual e nunca é cobrado de novo. Na segunda visita, com login feito, aparece só o carregamento e a plataforma abre direto. A venda NÃO acontece mais na entrada do site: os planos são vendidos pelos links de checkout (Sunize e Kiwify) em Configurações > Assinatura e Planos, ou pelos links de afiliado — assim a comissão do afiliado não é roubada pela tela de planos do site.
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
   git commit -m "AURORA AI"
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
3. **Pagamento (Sunize — gateway ATIVO):** adicione também as variáveis da Sunize (veja a seção "Pagamento real — Sunize" abaixo):
   - `SUNIZE_CHECKOUT_MENSAL`, `SUNIZE_CHECKOUT_TRIMESTRAL`, `SUNIZE_CHECKOUT_ANUAL`, `SUNIZE_CHECKOUT_VITALICIO` (links `https://pay.sunize.com.br/{slug}` dos 4 produtos, criados pela titular no painel da Sunize)
   - `SUNIZE_API_KEY`, `SUNIZE_API_SECRET` (credencial da API v2: Integrações > SunizeAPI > Nova credencial)
   - `SUNIZE_WEBHOOK_SECRET` (segredo do webhook, `whsec_…`, gerado na credencial)
   - `NEXT_PUBLIC_SITE_URL` (ex.: `https://viperai-tau.vercel.app`)
   - Opcional: `SUNIZE_PRODUCT_*` com os ids dos produtos.
   - A Cakto e o Mercado Pago continuam no código como alternativas, mas NÃO são o gateway ativo.
4. Clique em **Deploy** e espere terminar.
5. O link aparece no topo, tipo `https://viper-ai.vercel.app` — **esse é o link para todo mundo acessar, sem domínio próprio e sem pagar.** Abra no celular e no notebook e teste.

## Passo 5 — Teste

1. Abra o link, clique em **Entrar**, crie uma conta com e-mail e senha.
2. Teste: Hunter (buscar empresas), salvar um lead, avançar no CRM, registrar uma venda na **Central de Vendas**, criar uma meta em **Metas**.
3. Se der erro de login ou de banco, confira as 3 variáveis na Vercel (Settings > Environment Variables) e faça **Redeploy** (Deployments > três pontinhos > Redeploy).
4. Teste o pagamento com um **comprador de teste** (nunca com a sua própria conta de vendedora como compradora): escolha um plano em Configurações > Assinatura e Planos, pague no checkout da Sunize e confira se o plano só ativa depois da confirmação. Sem os links de checkout da Sunize, a compra de plano deve mostrar o erro de "não configurado" — e não cobrar nada.

## Pagamento real — Sunize (gateway ATIVO)

**Quem vende:** a conta Sunize é de um adulto titular (18+), conforme os termos da própria Sunize ("Quem tem 18 anos completos, CPF ou CNPJ válido no Brasil e conta bancária, corrente ou poupança, no mesmo CPF ou CNPJ"). **Nenhuma conta de pagamento é criada em nome do Nicolas (12 anos)** — plataformas de pagamento exigem 18 anos. A titular é quem cria os produtos, recebe os repasses (na conta bancária no nome dela, mesmo CPF) e gerencia cancelamentos no painel da Sunize.

**Como funciona de verdade (nada simulado — docs.sunize.com.br, API v2, consultada em 2026-12-08):**
- **Vitalício R$ 297 (único):** produto de venda única na Sunize. A compra de plano redireciona para o checkout `https://pay.sunize.com.br/{slug}`. O plano só é ativado quando a Sunize confirma a transação com `status = AUTHORIZED` (webhook verificado + tela de retorno confere em `/api/sunize/status`).
- **Mensal R$ 97 e Anual R$ 997 (recorrentes):** produtos de assinatura na Sunize, com recorrência mensal (`MENSAL`) e anual (`ANUAL`) — os dois únicos períodos recorrentes que a API v2 da Sunize oferece no Pix Automático (semanal/mensal/anual; no cartão recorrente, também bimestral e semestral). A compra de plano redireciona para o checkout do plano; a assinatura só fica ativa quando chega `SUBSCRIPTION_AUTHORIZED` ou `SUBSCRIPTION_RENEWED` com `status = ACTIVE`.
- **Trimestral R$ 147 (recorrente):** **ressalva** — a API v2 da Sunize NÃO tem período trimestral (só SEMANAL/MENSAL/BIMESTRAL/SEMESTRAL/ANUAL). O plano Trimestral só existe como produto/link de checkout criado no painel da Sunize. Confirme no painel se o produto pode ser criado com ciclo de 3 meses; se não puder, venda o Trimestral como acesso de 3 meses por pagamento único ou ajuste o plano com o dono. O código NÃO inventa uma recorrência trimestral via API.
- **Como o site sabe qual plano foi pago:** o link do checkout leva `?callback=viper-sunize:<plano>:...` — a Sunize devolve essa referência como `external_id` no webhook e no redirect pós-pagamento. Sem ela, o plano é identificado pelo produto ou, em último caso, pelo valor único do plano.
- **Webhook:** `POST /api/sunize/webhook` — valida a origem pela assinatura HMAC (`X-Webhook-Signature: t=...,v1=...`, HMAC-SHA256 de `t + "." + corpo cru` com `SUNIZE_WEBHOOK_SECRET`, `whsec_…`, recusando `t` com mais de 5 minutos) e **só grava na tabela `payments`** quando a origem é verificada. Transação com `status = AUTHORIZED` (`SALE_APPROVED`) e assinatura `SUBSCRIPTION_AUTHORIZED` / `SUBSCRIPTION_RENEWED` / `SUBSCRIPTION_RECOVERED` com `status = ACTIVE` contam como pago; `SUBSCRIPTION_CANCELED`, `SALE_REFUND` e `SALE_CHARGEBACK` gravam cancelamento/reembolso e não ativam nada. O webhook de transação da Sunize não traz campo `event` (o evento é inferido do `status` + do id `tr_...`/`sub_...`); o de assinatura traz `event`.
- **API v2 (conferência):** base `https://api.sunize.com.br/v2`, autenticação com os dois cabeçalhos `x-api-key` e `x-api-secret` em toda requisição. A tela de retorno confere a transação em `GET /v2/transactions/:id` (pago quando `AUTHORIZED`) e a assinatura em `GET /v2/subscriptions/:id` (ativa quando `ACTIVE`). O cancelamento via API é `POST /v2/subscriptions/:id/cancel` (rota `/api/sunize/cancel`). A criação de cobrança pela API v2 (`POST /v2/transactions` / `POST /v2/subscriptions`) NÃO é usada no checkout porque ela exige dados do comprador que o site não coleta (nome, telefone e CPF/CNPJ); esses dados são coletados no checkout hospedado da Sunize.
- **Voltas do checkout:** `/pagamento/sucesso`, `/pagamento/falha` e `/pagamento/pendente` — conferem a confirmação no servidor e só então ativam o plano neste navegador. A volta, sozinha, não ativa nada.
- **Gerenciar:** em Configurações > Assinatura e Planos dá para concluir um pagamento pendente, verificar o status e cancelar uma assinatura ativa (pela API, quando o id `sub_...` existe; senão, pela titular no painel da Sunize, em Vendas > Gestão de assinaturas — o webhook atualiza o status no site).
- **Taxas e saque:** a Sunize desconta a taxa dela antes de o dinheiro cair na conta da titular (Pix 3,99% + R$ 1,49 por transação aprovada, cartão 4,99% — valores do site da Sunize em 2026-12-08, confira no painel porque mudam), de onde ela saca para o banco no nome dela (mesmo CPF).

**Para ligar (titular, no painel da Sunize):**
1. Em sunize.com.br, crie os 4 produtos: Mensal (assinatura, R$ 97), Trimestral (assinatura, R$ 147 — ver ressalva acima), Anual (assinatura, R$ 997) e Vitalício (venda única, R$ 297). Criar o produto já cria o checkout — copie o link `https://pay.sunize.com.br/{slug}` de cada um.
2. Em cada produto, cadastre o redirect pós-pagamento para `https://SEU-SITE.vercel.app/pagamento/sucesso` (falha: `/pagamento/falha`, pendente: `/pagamento/pendente`).
3. Em Integrações > SunizeAPI, crie uma credencial (API v2): copie a `x-api-key` e a `x-api-secret`, e em **Configurar API** informe a Webhook URL `https://SEU-SITE.vercel.app/api/sunize/webhook`. O segredo do webhook (`whsec_…`) é o `SUNIZE_WEBHOOK_SECRET`.
4. Na Vercel, adicione `SUNIZE_CHECKOUT_MENSAL`, `SUNIZE_CHECKOUT_TRIMESTRAL`, `SUNIZE_CHECKOUT_ANUAL`, `SUNIZE_CHECKOUT_VITALICIO`, `SUNIZE_API_KEY`, `SUNIZE_API_SECRET`, `SUNIZE_WEBHOOK_SECRET` e `NEXT_PUBLIC_SITE_URL`, e faça Redeploy. Opcional: `SUNIZE_PRODUCT_*` (ids dos produtos).
5. Rode o `supabase/schema.sql` de novo para criar/atualizar a tabela `payments` (o SQL usa `if not exists` / `add column if not exists`, não quebra o que já existe).

**Sem os links de checkout, nada é cobrado:** a compra de plano mostra "Pagamento ainda não configurado pela dona da AURORA AI" e o usuário fica nela. Nenhum pagamento é inventado ou simulado em lugar nenhum. Sem `SUNIZE_WEBHOOK_SECRET`, o webhook não consegue verificar a origem e não registra nada como pago.

**Teste:** com um comprador de teste (nunca com a própria conta da titular como compradora), escolha um plano em Configurações > Assinatura e Planos, pague no checkout da Sunize e confira se o plano só ativa depois da confirmação — e se o webhook aparece como entregue (2xx) na Sunize (Integrações > SunizeAPI > eventos, ou `GET /v2/events`).

## Pagamento real — Cakto — MANTIDO, NÃO ATIVO

**Quem vende:** a conta Cakto é da mãe do Nicolas, adulta e titular da conta. **Nenhuma conta de pagamento é criada em nome do Nicolas (12 anos)** — plataformas de pagamento exigem 18 anos, e a Cakto proíbe conta de menor e o uso de documento de terceiro para o menor operar. A titular é quem cria os produtos, recebe os repasses (na conta bancária no nome dela, mesmo CPF) e gerencia cancelamentos no painel da Cakto.

**Como funciona de verdade (nada simulado):**
- **Vitalício R$ 297 (único):** produto de venda única na Cakto. A compra de plano redireciona para o checkout `https://pay.cakto.com.br/{id_da_oferta}`. O plano só é ativado quando a Cakto confirma `purchase_approved` com `status = paid` (webhook verificado + tela de retorno confere em `/api/cakto/status`).
- **Mensal R$ 97, Trimestral R$ 147, Anual R$ 997 (recorrentes):** produtos de assinatura na Cakto, com recorrência de 1, 3 e 12 meses definida no produto, no painel. A compra de plano redireciona para o checkout do plano; a assinatura só fica ativa quando chega `purchase_approved` (primeiro ciclo) ou `subscription_renewed` com `status = paid`.
- **Como o site sabe qual plano foi pago:** o link do checkout leva `?callback=viper-cakto:<plano>:...` — a Cakto devolve essa referência no webhook (`data.callback`) e no redirect pós-pagamento. Sem ela, o plano é identificado pelo produto/oferta ou, em último caso, pelo valor único do plano.
- **Webhook:** `POST /api/cakto/webhook` — valida a origem pela assinatura HMAC (`X-Cakto-Signature`, com `CAKTO_WEBHOOK_SECRET`) e/ou pelo campo `secret` do corpo, e **só grava na tabela `payments`** quando a origem é verificada. `purchase_approved` / `subscription_renewed` com `status = paid` contam como pago; `subscription_canceled`, `refund` e `chargeback` gravam cancelamento/reembolso e não ativam nada. Se a API da Cakto estiver configurada, o pedido ainda é conferido na API (best-effort).
- **Voltas do checkout:** `/pagamento/sucesso`, `/pagamento/falha` e `/pagamento/pendente` — conferem a confirmação no servidor e só então ativam o plano neste navegador. A volta, sozinha, não ativa nada.
- **Gerenciar:** em Configurações > Assinatura e Planos dá para concluir um pagamento pendente e verificar o status. Cancelar uma assinatura é feito pela titular no painel da Cakto (Assinaturas); o webhook atualiza o status no site.
- **Taxas e saque:** a Cakto desconta a taxa dela antes de o dinheiro cair na conta da titular, de onde ela saca para o banco no nome dela (mesmo CPF). Confira os valores no painel da Cakto, porque mudam.

**Para ligar (titular, no painel da Cakto):**
1. Em app.cakto.com.br, crie os 4 produtos: Mensal (assinatura, 1 mês, R$ 97), Trimestral (assinatura, 3 meses, R$ 147), Anual (assinatura, 12 meses, R$ 997) e Vitalício (venda única, R$ 297). Criar o produto já cria o checkout — copie o link `https://pay.cakto.com.br/{id_da_oferta}` de cada um.
2. Em cada produto, cadastre o redirect pós-pagamento para `https://SEU-SITE.vercel.app/pagamento/sucesso` (falha: `/pagamento/falha`, pendente: `/pagamento/pendente`).
3. Em Integrações > Webhooks, crie o webhook para `https://SEU-SITE.vercel.app/api/cakto/webhook` com os eventos `purchase_approved`, `subscription_renewed`, `subscription_canceled`, `refund` e `chargeback`, e copie o secret gerado.
4. Na Vercel, adicione `CAKTO_CHECKOUT_MENSAL`, `CAKTO_CHECKOUT_TRIMESTRAL`, `CAKTO_CHECKOUT_ANUAL`, `CAKTO_CHECKOUT_VITALICIO`, `CAKTO_WEBHOOK_SECRET` e `NEXT_PUBLIC_SITE_URL`, e faça Redeploy. Opcional: `CAKTO_PRODUCT_*` (ids dos produtos) e `CAKTO_CLIENT_ID` + `CAKTO_CLIENT_SECRET` (Integrações > Cakto API, escopos read/write products, offers, orders, subscriptions, webhooks) para conferir pedidos na API.
5. Rode o `supabase/schema.sql` de novo para criar/atualizar a tabela `payments` (o SQL usa `if not exists` / `add column if not exists`, não quebra o que já existe).

**Sem os links de checkout, nada é cobrado:** a compra de plano mostra "Pagamento ainda não configurado pela dona da AURORA AI" e o usuário fica nela. Nenhum pagamento é inventado ou simulado em lugar nenhum. Sem `CAKTO_WEBHOOK_SECRET`, o webhook não consegue verificar a origem e não registra nada como pago.

**Teste:** com um comprador de teste (nunca com a própria conta da titular como compradora), escolha um plano na primeira visita, pague no checkout da Cakto e confira se o plano só ativa depois da confirmação — e se o webhook aparece no painel da Cakto como entregue (2xx).

## Pagamento real — Mercado Pago (Pix, cartão e boleto) — MANTIDO, NÃO ATIVO

> O Mercado Pago continua no código (`lib/mercadopago.ts`, rotas `/api/mercadopago/*`), mas **não é mais o gateway ativo** — o ativo é a Sunize (seção acima). A conta Mercado Pago tentada em nome do Nicolas (12 anos) foi abandonada: menor de idade não pode ter conta de pagamento.

**Como funciona de verdade (nada simulado):**
- **Vitalício R$ 297 (único):** a compra de plano cria uma preferência do Checkout Pro (`POST /checkout/preferences`) e redireciona o cliente para pagar no Mercado Pago. O plano só é ativado quando o Mercado Pago confirma `status = approved` (tela de retorno confere na API + webhook grava na tabela `payments`).
- **Mensal R$ 97, Trimestral R$ 147, Anual R$ 997 (recorrentes):** a compra de plano cria uma assinatura (`POST /preapproval`, com modelo `preapproval_plan` quando os IDs estão configurados) e redireciona o cliente para autorizar no Mercado Pago. A assinatura só fica ativa quando o status é `authorized`. Frequências: 1 mês, 3 meses e 12 meses.
- **Pix na assinatura, honestidade:** o cartão é cobrado automaticamente a cada ciclo. **No Pix, cada renovação precisa da autorização do pagador** — o Pix não debita sozinho. Isso está escrito na compra de plano.
- **Webhook:** `POST /api/mercadopago/webhook` — verifica a assinatura HMAC (`x-signature`, com `MERCADO_PAGO_WEBHOOK_SECRET`) quando configurada e **sempre** busca o pagamento/assinatura na API com o token antes de gravar. O corpo da notificação, sozinho, nunca marca nada como pago. Configure essa URL no painel do Mercado Pago > Webhooks.
- **Voltas do checkout:** `/pagamento/sucesso`, `/pagamento/falha` e `/pagamento/pendente` — conferem o status na API do servidor e só então ativam o plano neste navegador.
- **Gerenciar:** em Configurações > Assinatura e Planos dá para concluir um pagamento pendente, verificar o status e cancelar uma assinatura ativa.
- **Taxas:** o Mercado Pago desconta a taxa dele antes de o dinheiro cair na conta do dono (Pix, cartão e boleto têm taxas diferentes e mudam — confira no painel do Mercado Pago). O dinheiro cai na conta Mercado Pago do dono, de onde ele saca para o banco.

**Para ligar (dono):**
1. Crie a conta no Mercado Pago e, no Painel do desenvolvedor > Suas integrações, crie uma aplicação e copie o **Access Token de produção** (não o de teste — Pix só funciona em produção).
2. Na Vercel, adicione `MERCADO_PAGO_ACCESS_TOKEN` (secreto), `MERCADO_PAGO_WEBHOOK_SECRET` (crie o webhook apontando para `https://SEU-SITE.vercel.app/api/mercadopago/webhook`) e `NEXT_PUBLIC_SITE_URL`, e faça Redeploy.
3. (Opcional, recomendado) Ligue `MERCADO_PAGO_SETUP_ENABLED=true`, faça redeploy, chame `POST https://SEU-SITE.vercel.app/api/mercadopago/setup-plans` uma vez, copie os 3 IDs devolvidos para `MERCADO_PAGO_PLAN_MENSAL` / `_TRIMESTRAL` / `_ANUAL`, desligue a variável (`false`) e faça redeploy. Sem os IDs, a assinatura é criada com a recorrência inline — funciona igual para o pagador.
4. Rode o `supabase/schema.sql` de novo para criar a tabela `payments` (o SQL usa `if not exists`, não quebra o que já existe).

**Sem o token, nada é cobrado:** a compra de plano mostra "Pagamento ainda não configurado pelo dono" e o usuário fica nela. Nenhum pagamento é inventado ou simulado em lugar nenhum.

## O que ainda NÃO está ligado de verdade (honestidade)

- **Busca real de empresas:** o Hunter deste projeto mostra empresas de **demonstração local** (nomes gerados a partir do nicho/cidade, com score determinístico). Para empresas reais, precisa de uma chave da **Google Places API** (Google Cloud, tem cota gratuita) e ligar a busca no código em `app/hunter/page.tsx`. Nenhum dado real foi inventado aqui.
- **Login com Google:** o botão "Continuar com Google" existe na tela de login e chama o OAuth do Supabase de verdade, mas o provedor Google precisa ser ativado (veja "Login com Google (OAuth)" abaixo). Sem ativar, o Supabase devolve erro e a tela mostra o motivo. O login com e-mail/senha já funciona.
- **Pagamento real:** **ligado via Sunize** (veja a seção acima), conta de um adulto titular. Sem os links de checkout `SUNIZE_CHECKOUT_*` na Vercel, a compra mostra erro e nenhum pagamento é processado — nada é simulado. A Cakto e o Mercado Pago continuam no código como alternativas, mas não são o gateway ativo. Os mesmos 4 planos também existem na **Kiwify** (Pix Automático, cartão e boleto; afiliados a 30%) — os links diretos estão em Configurações > Assinatura e Planos. A confirmação da Kiwify ativa o plano automaticamente quando o webhook está configurado (KIWIFY_WEBHOOK_SECRET no Vercel + webhook criado no painel da Kiwify, URL https://viperai-tau.vercel.app/api/kiwify/webhook). Sem isso, a ativação é manual. As taxas da Sunize/Kiwify são descontadas por elas antes de o dinheiro cair na conta da titular; confira os valores no painel de cada uma, porque mudam.
- **Publicação de sites dos clientes:** o Studio cria a prévia do site, mas publicar num domínio real depende da hospedagem configurada. Não é automático neste projeto.

## Evolução profissional (2026-12-08) — o que mudou

### 1. Tela de planos removida da entrada
O fluxo era Carregamento → Planos → Login → plataforma. Agora é **Carregamento → Login → plataforma**. A tela de planos roubava a comissão dos afiliados: quem comprava pelo site pagava pelo link do site, não pelo link do afiliado. Os planos NÃO foram apagados: eles continuam nas plataformas de pagamento (Sunize e Kiwify) e a compra acontece em Configurações > Assinatura e Planos (checkout Sunize) ou pelos links diretos/afiliados. O componente antigo `components/PlansGate.tsx` foi removido; a compra pela Sunize agora mora em `components/PlanCheckout.tsx`.

### 2. Painel do Dono profissional (`/admin`)
- **Dashboard:** total de usuários, aguardando aprovação, ativos, bloqueados, planos ativos e planos expirados.
- **Gestão de clientes:** pesquisa por nome ou e-mail, filtros por status e tipo de plano.
- **Ações:** aprovar, recusar, bloquear, desbloquear e trocar o plano de qualquer usuário (o vencimento é recalculado no servidor na hora da troca).
- **Auditoria:** toda ação administrativa fica registrada na tabela `admin_audit_log` e aparece no fim do painel.
- **Expiração:** o status do plano é calculado no servidor, com a hora do servidor, a partir de `plan_expires_at` (Mensal +1 mês, Trimestral +3, Anual +12, Vitalício nunca vence). O botão "Verificar expirações" (`POST /api/admin/expire`) confere quem está vencido agora.
- **Aprovação de cadastro:** todo cadastro novo nasce com status `pending` (aguardando aprovação) e só usa a plataforma depois que o dono aprova. Contas com role `owner` já nascem ativas.
- **Segurança (RBAC):** a permissão é verificada no servidor, em cada rota `/api/admin/*` (`lib/admin-server.ts`): o token da sessão é validado no Supabase e a role é lida de `profiles` com service_role. O dono NÃO pode alterar o próprio status/plano nem o de outro dono. Nada do navegador (localStorage, botão "Sou o dono") é confiado — esse botão foi removido. Frontend e backend validam (e-mail, plano, ação) com as mesmas regras em `lib/validation.ts`.
- **Para ativar o painel:** rode o `supabase/schema.sql` atualizado no Supabase (cria as colunas `status`, `plan_started_at`, `plan_expires_at` e a tabela `admin_audit_log`) e defina `role = 'owner'` no seu usuário na tabela `profiles`. Sem isso, a API devolve 403 e a tela explica o motivo.

### 3. Ativação automática do plano pelo webhook
Quando o gateway confirma um pagamento (webhook verificado — Sunize, Cakto ou Mercado Pago), o servidor ativa o plano do pagador (resolve o usuário pelo e-mail, grava plano + início + vencimento calculados no servidor). Se o e-mail do pagador não tiver usuário na Aurora, o pagamento fica registrado na tabela `payments`, mas o plano não é ativado — o dono ativa manualmente no Painel do Dono.

### 4. Login com Google (OAuth) — o que falta configurar
O código está pronto (botão na tela de login). Para ligar, sem inventar credencial nenhuma:
1. **Google Cloud Console** (https://console.cloud.google.com/apis/credentials): crie um projeto (ou use um existente) → "Criar credenciais" → "ID do cliente OAuth" → tipo "Aplicativo da Web". Em "URIs de redirecionamento autorizados", adicione `https://<SEU-PROJETO>.supabase.co/auth/v1/callback` (troque `<SEU-PROJETO>` pelo ref do seu projeto Supabase). Anote o **Client ID** e o **Client Secret**.
2. **Supabase Dashboard** → Authentication → Providers → Google → ative ("Enabled") e cole o Client ID e o Client Secret do passo 1. Salve.
3. Pronto: o botão "Continuar com Google" passa a funcionar. Sem esses dois passos, ele mostra o erro do Supabase e não inventa login nenhum.

## Se der erro

- "Supabase ainda não configurado" na tela de login → as variáveis não foram coladas na Vercel ou o deploy foi feito antes delas. Cole e faça Redeploy.
- Erro no SQL do Supabase → rode o `schema.sql` de novo; as tabelas usam `if not exists`, então não quebra.
- Build falhou na Vercel → abra o log do deploy, copie o erro e me mande.

## Arquivos importantes

- `README_PT-BR.md` — este guia
- `supabase/schema.sql` — tabelas do banco
- `.env.example` — modelo das variáveis (copie para `.env.local` para rodar no notebook com `npm install` + `npm run dev`)
- `package.json` — scripts: `npm run dev`, `npm run build`, `npm run start`

### 5. Aprovação de cadastro — se não funcionar
- **Painel do Dono abre, mas a lista fica vazia ou aparece o aviso de "chave de serviço inválida":** a lista e as aprovações dependem da `SUPABASE_SERVICE_ROLE_KEY` no Vercel. Copie a chave atual em Supabase → Settings → API Keys → `service_role` (secret) → Vercel → projeto viperai → Settings → Environment Variables → `SUPABASE_SERVICE_ROLE_KEY` → Save → Deployments → Redeploy. Depois abra o /admin e clique em "Recarregar lista".
- **Usuário novo não aparece para aprovar:** a linha em `profiles` é criada no login (`ensureOwnProfile`, `lib/profile.ts`). Se o cadastro foi feito antes dessa correção, basta o usuário entrar de novo na plataforma que a linha é criada como `pending` e aparece no painel.
- **Conta fica em "aguardando aprovação":** o dono aprova em /admin (botão Aprovar). O usuário não precisa fazer mais nada: na tela "CONTA EM ANÁLISE", o botão "VERIFICAR STATUS DO ACESSO" relê o status e, aprovado, entra direto na plataforma. Não há comprovante de pagamento — a aprovação é do dono, não por comprovante.
- **O dono nunca fica preso na análise:** a trava de status (`components/OnboardingGate.tsx`) sempre deixa entrar quem tem role `owner`, qualquer que seja o status gravado.

## Instalar a AURORA AI no celular (PWA)

A AURORA AI é um PWA: dá para instalar no celular como um app, abrindo em tela cheia, sem a barra do navegador.

- **Android (Chrome):** abra o site, toque no botão **“Instalar app”** na barra superior (ele usa o convite real do navegador). Se o botão não aparecer, use o menu **⋮** do Chrome → **“Instalar app”** ou **“Adicionar à tela inicial”**.
- **iPhone (Safari):** toque em **Compartilhar** → **“Adicionar à Tela de Início”**. (O iOS não mostra o botão automático do Chrome; use o passo manual.)
- O app instalado abre rápido: o service worker (`public/sw.js`) deixa os arquivos estáticos em cache. Ele **nunca** intercepta login, sessão, APIs do Supabase ou pagamentos — só assets estáticos do próprio site. Navegação é sempre pela rede, com o cache só como fallback offline.
- Quando houver uma versão nova, o app **atualiza sozinho**: o service worker novo assume (`public/sw.js`, v3) e a página recarrega uma única vez, sem botão e sem aviso (`components/PwaRegister.tsx`, com trava contra loop e espera se o usuário estiver digitando). O app também procura versão nova quando volta ao foco e a cada 30 minutos com o app aberto.
- Arquivos: `public/manifest.json`, ícones em `public/icons/` (192/512 maskable + apple-touch 180), `components/InstallApp.tsx`, `components/PwaRegister.tsx`.

## Carregamento e sessão — correção (2026-12-09)

- **A Home não pode mais travar nos esqueletos de carregamento:** todo carregamento de dados tem prazo duro de 8 s (`lib/use-load.ts` + `lib/timeout.ts`). Se o banco demorar demais, a Home mostra o painel com zeros e um aviso com "Tentar de novo", nunca o esqueleto para sempre. O mesmo vale para Leads, CRM, Vendas e Metas. As consultas ao Supabase também têm prazo (`lib/data.ts`), a migração de dados locais virou best-effort (nunca trava a leitura) e a navegação do service worker tem prazo de 10 s (`public/sw.js`, v2).
- **A sessão agora persiste ao fechar e reabrir o app:** o cliente Supabase é único por carregamento (`lib/supabase.ts`, singleton com `persistSession`, `autoRefreshToken` e login com Google em fluxo PKCE, mais robusto no celular/PWA). Antes, cada chamada criava um cliente novo e os vários clientes brigavam pela mesma sessão guardada — com o token vencido, a disputa podia apagar a sessão e o app pedia login de novo a cada abertura. O portão de entrada (`components/OnboardingGate.tsx`) também não manda mais para o login com base numa única leitura lenta: ele tenta de novo antes de concluir que não há sessão. Conta pendente/bloqueada continua vendo "CONTA EM ANÁLISE" — a aprovação do dono não mudou.

## Toque no celular sem travar — correção (2026-12-09)

- **O problema:** tocar em qualquer coisa no celular (app instalado OU navegador, Android e iPhone) congelava a página. A causa não era um bug de JavaScript e sim o custo de renderização: `background-attachment: fixed` + camada fixa com máscara + `backdrop-filter: blur()` em todos os cards (e no TopBar/Menu) faziam o Safari do iPhone e o Chrome de Android re-rasterizarem a página inteira a cada toque. Animações infinitas (radar, ping, pulso) e de entrada em cada navegação agravavam.
- **A correção (`app/globals.css`, seção "PERFORMANCE NO CELULAR"):** em telas de toque (`@media (pointer: coarse)`) o fundo fixo e a camada de textura somem, o blur some (cards com fundo sólido opaco), o scroll volta a ser instantâneo, as animações de entrada e as infinitas são desligadas e o hover não levanta mais o card. No desktop (mouse) o visual premium continua exatamente igual.
- **Kanban (`app/crm/page.tsx`):** o arrastar agora atualiza no máximo 1 vez por frame (requestAnimationFrame) em vez de a cada evento de ponteiro — o toque rola livre e o card fantasma acompanha sem congelar.
- **Atualização automática (`components/PwaRegister.tsx`):** a recarga automática agora espera 3 s sem nenhuma interação (toque/clique) antes de acontecer, além das travas que já existiam (não recarrega digitando, aba oculta ou em loop). O botão de atualizar continua fora — a atualização segue silenciosa.
- **Menos buscas redundantes (`lib/profile.ts`, `components/Nav.tsx`):** a leitura do perfil/role só refaz em troca real de conta (login/logout); a renovação automática do token (`TOKEN_REFRESHED`) não dispara mais busca no banco nem re-render do menu.
