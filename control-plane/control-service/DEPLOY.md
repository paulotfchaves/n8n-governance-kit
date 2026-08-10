# Deploy do control-service (Railway → <SEU-DOMINIO>)

App Next.js (App Router). **Buildado via Dockerfile na raiz do repo** (`/Dockerfile`), porque o
control-service importa `control-plane/provisioner` + `control-plane/onboarding` (build) e usa
`client-kit/` (runtime) — o build context precisa do monorepo. O `.railwayignore` sobe só
`control-plane/` + `client-kit/` + `Dockerfile`. **Root Directory do serviço = vazio** (raiz).

## ✅ Já provisionado (2026-06-18)

| Recurso | ID / valor |
|---|---|
| Projeto | `equipe-invisivel` · `<ID-DO-PROJETO>` (workspace do operador) |
| Postgres | serviço `Postgres` · `<ID-DO-SERVICO-POSTGRES>` (schema migrado + validado E2E) |
| App | serviço `control-service` · `<ID-DO-SERVICO-APP>` · **rodando** |
| URL | `https://<seu-servico>.up.railway.app` |
| Envs setados | `DATABASE_URL` (ref Postgres), `MASTER_SECRET`, `LICENSE_WORKER_URL`, `LICENSE_WORKER_SECRET` |

**Falta (manual):** `HUBLA_WEBHOOK_TOKEN` (painel hub.la, passo 5), `N8N_OWNER_EMAIL_DOMAIN`, `SMOKE_TESTED=1` (só após smoke real), domínio custom `<SEU-DOMINIO>`, e o webhook na hub.la.

Redeploy: `railway up --service control-service --detach` (da raiz do repo).

## 1. Railway — projeto + Postgres

1. Crie um projeto Railway (ou use um existente) e adicione um **PostgreSQL**.
2. Crie um serviço a partir deste repo, **Root Directory = `control-plane/control-service`**.
   - Build: Nixpacks detecta Next.js (`npm install && npm run build`).
   - Start: `npm run start` (já no `railway.json`).

## 2. Variáveis de ambiente (serviço)

| Var | Valor |
|-----|-------|
| `DATABASE_URL` | referência ao Postgres do projeto (Railway injeta) |
| `MASTER_SECRET` | **32+ bytes aleatórios** — `openssl rand -base64 32`. Deriva o `update_token` por comprador; **se mudar, todos os update_tokens existentes invalidam.** |
| `HUBLA_WEBHOOK_TOKEN` | o token gerado no painel da hub.la (passo 5) — comparado no header `x-hubla-token` |
| `N8N_OWNER_EMAIL_DOMAIN` | domínio do email-worker (ex: `<SEU-DOMINIO>`) — usado no owner-setup do n8n provisionado |
| `LICENSE_WORKER_URL` / `LICENSE_WORKER_SECRET` | do Cloudflare email-worker (captura da license key) |
| `SMOKE_TESTED` | **deixe ausente até validar** — o provision real é bloqueado sem smoke test (guard do `railway-provision.mjs`). Defina `1` só depois de um teste real contra uma conta Railway de teste. |
| `REQUIRE_PURCHASE` | `1` = exige comprador cadastrado na tabela `buyers` (instância paga); ausente ou `0` = modo grátis, qualquer usuário pode provisionar sem gate de compra |

## 3. Migração do banco

Com `DATABASE_URL` apontando pro Postgres real, rode **uma vez**:
```bash
npm run migrate    # aplica migrations/001_init.sql (idempotente)
```
(Railway: `railway run npm run migrate`, ou um one-off shell no serviço.)

## 4. Domínio

Aponte **`<SEU-DOMINIO>`** pro serviço (Railway → Settings → Networking → Custom Domain → criar CNAME no DNS).

## 5. Webhook da hub.la (Produto 1 — entrada)

No painel do **produtor** na hub.la: **Integrações → Webhooks → Ativar** (gera o token → cole em `HUBLA_WEBHOOK_TOKEN`), depois **Adicionar regra**:
- **URL:** `https://<SEU-DOMINIO>/api/webhook/hubla`
- **Eventos:** `customer.member_added`, `customer.member_removed` (essenciais) + `invoice.payment_succeeded`, `subscription.deactivated`, `invoice.refunded`, `invoice.payment_failed`.
- Confirme que a regra está em **v2.0.0**.
- ⚠️ Pegue a **lista de IPs** da hub.la no suporte se quiser allowlist no proxy (opcional — o `x-hubla-token` já autentica).

## 6. Smoke E2E (validação só conta E2E real)

1. **Webhook:** faça uma compra de teste na hub.la → confirme um `buyers` com `status=whitelisted` (capture os valores reais de `type`/`status` do 1º evento).
2. **Painel:** abra `<SEU-DOMINIO>`, preencha email (do teste) + nome + Railway Account Token de teste → acompanhe o stepper → baixe o kit.
3. **Update:** `node publish-update.mjs --version 2026-07 --changelog "teste"` → no kit, `/atualizar-equipe` → confirme que recebe o manifesto.
4. Só então defina `SMOKE_TESTED=1` pra liberar provisões reais.

## Notas
- `node_modules`/`.next`/`.env` são gitignored — Railway builda do zero.
- O `_staging/kits/` (zips gerados) é efêmero no container; o download é one-time (in-memory). Em escala, mover pra R2/KV.
- O token Railway do comprador **nunca** é persistido — só vive na closure do provision-job.
