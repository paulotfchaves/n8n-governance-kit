# Handoff — Equipe Invisível (2026-06-18)

## TL;DR
Sistema **inteiro construído, deployado e validado E2E com infra real**. Vivo na Railway. Os 2 PRs estão abertos (não-merged). Provisionamento real funciona ponta a ponta (n8n + licença + kit).

## O que é
Provisiona, pra um usuário **leigo**, seu próprio n8n na Railway + entrega um **client-kit** governado pro Claude Code/Codex (agente `/n8n-ops`). 3 produtos: (1) kit + n8n auto-provisionado, (2) atualização mensal, (3) limite por assinatura. Domínio: `<control>.<SEU-DOMINIO>`. Entrada via webhook hub.la.

## Estado por parte

### Client-kit — `client-kit/` (PR #1, branch `feat/equipe-invisivel-control-service`)
Ondas A–D: gates físicos (`settings.json` ask/deny + hooks), segurança (.gitignore protege token), comandos `/configurar` · `/credenciais` · `/promover` (fluxo isolado) · `/integrar-api` · `/infra` · `/atualizar-equipe` · `/aprender` · `/n8n-backup|health|failures`, `preferencias.json` (gate de linguagem), memory + **auto-aprendizado** (capture-failure → `/aprender` → `memory/learned/`). AIOX-free.

### Control-service — `control-plane/control-service/` (PR #2, branch `feat/control-service-impl`, stacked sobre PR #1)
Next.js 14 (App Router). Planos 1–4 + Produto 2:
- **lib/**: db, identity (ULID+HKDF), hubla-webhook, provision-state (fases), buyers, provision-requests, limits, handlers (lógica das rotas), provision-runner (engine), provision-job (wiring bg), downloads (one-time), updates (publish).
- **app/api/**: `/webhook/hubla` · `/solicitar` · `/provision` · `/status/[id]` · `/atualizar` · `/download/[token]`.
- **app/page.js**: painel stepper (form → fases → download), tema escuro+violeta.
- `publish-update.mjs` (CLI pra popular `updates_registry`).

## Deploy — VIVO
- **Projeto Railway** `equipe-invisivel` (`<PROJECT-ID>`), workspace **<WORKSPACE>** (`<WORKSPACE-ID>-…`), env production (`<ENV-ID>-…`).
- **Postgres** (`<DB-ID>-…`): schema migrado + **validado E2E** (todos os testes de integração verdes contra o Postgres real).
- **App `control-service`** (`<SERVICE-ID>-…`): `https://<seu-servico>.up.railway.app` + custom **`<control>.<SEU-DOMINIO>`** (DNS OK).
- **Build via Dockerfile na RAIZ** (`/Dockerfile`) — NÃO Nixpacks: o control-service importa `control-plane/provisioner`+`onboarding` (build) e usa `client-kit/` (runtime), então o build context precisa do monorepo. `.railwayignore` sobe só `control-plane/`+`client-kit/`+`Dockerfile`. **Root Directory do serviço = vazio**.
- **Envs setados:** `DATABASE_URL` (ref Postgres), `MASTER_SECRET` (NÃO mudar — invalida update_tokens), `LICENSE_WORKER_URL/SECRET`, `N8N_OWNER_EMAIL_DOMAIN=<SEU-DOMINIO>`, `SMOKE_TESTED=1`.
- **Whitelist:** `<EMAIL-DO-OPERADOR>` inserido em `buyers` (status=whitelisted) pra smoke.
- CLI Railway autenticada como **the operator** (`<EMAIL-DO-OPERADOR>`).

## Validação E2E (smoke real PASSOU)
Provision real (conta cliente B, token de teste) → projeto Railway + n8n queue + domínio + env + owner/api-key/mcp-token + **`license_activated:true`** (email-worker capturou a chave). Projeto de teste já deletado. **2 bugs reais corrigidos:**
1. `setN8nEnv`: 10 `variableUpsert` (10 redeploys) → 1 `variableCollectionUpsert` (batch) — era "deployment rate limit exceeded".
2. `owner-setup` HTTP 404: adicionado `waitForN8n` (poll `/healthz` 200×2) antes do owner-setup — o n8n estava no meio do restart pós env-redeploy.

## Próximos passos
- **Merge dos PRs #1 e #2** (decisão do dono; `git push`/merge = @devops/confirmação).
- (Opcional) rerodar o **painel** pra ver a UX completa até o download do kit (cria um n8n de teste — deletar depois).
- Follow-ups menores (ver `.git/sdd/progress.md`): rate-limit/WAF no `/status` (enumeração por ULID); create/delete do MCP `n8n-native` não listados no `settings.json` do kit (nomes incertos; default já é prompt).
- **BACKLOG — one-time clear da senha do owner n8n**: hoje `n8n_owner_password` persiste plaintext em `provisions` (migration 002) e é exibida na tela final. Apagar a senha do DB após o 1º acesso à tela `ready` (ou após o download do kit), espelhando o padrão one-time do `download_token`.
- hub.la: o dono já configurou o `HUBLA_WEBHOOK_TOKEN` no painel hub.la.

## Comandos úteis
```bash
# testes do control-service (banco precisa de TEST_DATABASE_URL real)
cd control-plane/control-service && TEST_DATABASE_URL=<postgres-url> npm test
# redeploy (da RAIZ do repo)
railway up --service control-service --detach
# migrate num DATABASE_URL real
railway run --service control-service npm run migrate   # ou TEST_DATABASE_URL=... npm run migrate
# smoke do provisionador (token Account de teste; LICENSE_WORKER_* do control-plane/.env)
export $(grep ^LICENSE_WORKER control-plane/.env | xargs)
RAILWAY_TOKEN=<account-token> N8N_OWNER_EMAIL_DOMAIN=<SEU-DOMINIO> \
  node control-plane/provisioner/railway-provision.mjs --name "Smoke" --i-confirmed-smoke-tested
# logs de build de um deploy
railway logs --build <deployment-id> --lines 80
```

## Referências
- Design: `docs/superpowers/specs/2026-06-17-equipe-invisivel-control-service-e-kit-governado-design.md`
- Planos: `docs/superpowers/plans/` · Deploy: `control-plane/control-service/DEPLOY.md` · Ledger: `.git/sdd/progress.md`

## Gotchas
- Deploy é via **Dockerfile na raiz** (não Nixpacks). Root Directory ISOLA no subdir — por isso falhou; o Dockerfile com context=raiz resolve.
- Testes de banco fazem **SKIP** sem `TEST_DATABASE_URL`.
- `timeout` não existe no zsh do mac; Docker Desktop local travou (daemon preso) — usei o Postgres real da Railway pra validar.
- Tudo commitado nas branches; nada na `main` (merge é do dono).
