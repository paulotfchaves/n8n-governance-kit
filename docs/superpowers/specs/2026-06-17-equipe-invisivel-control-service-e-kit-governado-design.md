# Equipe Invisível — Control Service + Client-kit Governado (Design Spec)

- **Data:** 2026-06-17
- **Status:** Aprovado para planejamento (writing-plans)
- **Autor:** Paulo Chaves (com Claude Code)
- **Escopo:** Evoluir o pipeline atual (provision E2E validado) para um produto completo: painel de provisionamento faseado + banco de controle + entrada hub.la + atualização mensal governada + client-kit com governança n8n 100% operável "sem abrir o n8n".

---

## 1. Contexto e objetivo

A Equipe Invisível provisiona, para um usuário **leigo**, seu próprio n8n na Railway (conta dele, via Account Token) + entrega um **client-kit** pronto para Claude Code / Codex, com o agente governado `/n8n-ops` (Nova). O pipeline de provisão já foi **validado E2E em 2026-06-17** contra Railway/n8n/Cloudflare reais.

Hoje a identidade do comprador é apenas um **email numa `allowlist.txt`** — sem banco, sem ID de provisionamento, sem entrada automática (hub.la), sem limite, sem rota de atualização. Os 3 tokens (Railway, n8n API, n8n MCP) vivem só em memória (bom — manter).

Este spec fecha esses gaps mantendo as duas linhas vermelhas do produto:
1. **Token Railway/n8n do comprador nunca é persistido** (só vive na closure in-flight).
2. **Governança n8n é física** (gates de harness `ask`/`deny` + hooks de auditoria), não boa vontade da persona.

### Produtos (do dono)

1. **Acesso ao client-kit + n8n auto-provisionado** na conta Railway do comprador (via Account Token) + workflows base.
2. **Atualização mensal** de workflows/integrações via comando `/atualizar-equipe`, batendo uma rota autenticada.
3. **Limite de provisionamento de client-kit por mês**, por tipo de assinatura (default: ilimitado para todos).

---

## 2. Decisões travadas

| # | Decisão | Escolha |
|---|---------|---------|
| D1 | Entrada hub.la → whitelist | **Webhook/postback hub.la** (event-driven; banco é a fonte de verdade — não há API REST pública de leitura) |
| D2 | Stack do control-service + banco | **Railway + Postgres**; painel em **Next.js** (App Router, fullstack) em `<control>.<SEU-DOMINIO>` |
| D3 | Mecanismo de update mensal | **Manifesto versionado + import local governado** (kit aplica via n8n MCP no fluxo isolado; token Railway nunca sai da máquina do comprador) |
| D4 | `preferencias.json` | **3 níveis de linguagem + campo de proatividade** |
| D5 | Auth da rota `/atualizar` | **`provisioning_id` + `update_token` opaco** (derivado por HKDF de um master secret; banco não guarda segredo reversível) |
| D6 | Auth do webhook hub.la | **`x-hubla-token` (shared secret no header)** + dedupe por `x-hubla-idempotency`. **Sem IP allowlist.** |
| D7 | Painel | **Stepper faseado estilo genio/Nexo**, tema escuro + accent violeta (ver §6.2). Painel **standalone** (hub.la não tem app embed como o Nexo da Nuvemshop); comprador chega por link pós-compra. |

### Premissas confirmadas

- "Controle de execução / limite" = **nº de provisionamentos de kit por mês** (não execuções de workflow no n8n do cliente).
- O `AGENTS.md` do **cliente** passa a viver dentro do `client-kit/` (o da raiz continua sendo o do operador). Codex e Claude leem o mesmo gate de `preferencias.json`.

---

## 3. Arquitetura

```
hub.la (compra aprovada)
   │  POST webhook v2  { type, version:"2.0.0", event:{...} }   header: x-hubla-token, x-hubla-idempotency
   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ CONTROL SERVICE — Next.js (App Router) @ <control>.<SEU-DOMINIO> · Railway │
│                                                                              │
│  Rotas (app/api):                              Postgres (Railway):           │
│   POST /api/webhook/hubla   ── valida token ──▶  buyers                       │
│   POST /api/solicitar       ── registra IP ───▶  provision_requests           │
│   POST /api/provision       ── faseado ───────▶  provisions (phases jsonb)    │
│   GET  /api/status/:id      ── poll ──────────▶  updates_registry             │
│   POST /api/atualizar       ── Bearer token ──▶                              │
│   GET  /api/download/:token ── one-time ──────                               │
│                                                                              │
│  Reusa libs validadas (control-plane/provisioner/*.mjs):                     │
│   railway-provision.mjs · kit-builder.mjs · wire-kit.mjs                      │
│   → token Railway só na closure in-flight, NUNCA no banco/log                 │
└─────────────────────────────────────────────────────────────────────────────┘
   │  zip: equipe_invisivel_{slug}.zip  (download one-time)
   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ CLIENT-KIT (zip do comprador · AIOX-free · governado)                        │
│   preferencias.json   (Claude E Codex leem antes de agir — gate duplo)        │
│   .equipe/identity.json  { provisioning_id, email, plano, control_url,        │
│                            update_token }   + version.json                    │
│   .claude/  /n8n-ops (Nova) + settings(ask/deny) + hooks + skills n8n         │
│   credenciais/   (intake .txt → cria cred no n8n → zera valor)                │
│   comandos:  /configurar · /integrar-api · /promover · /atualizar-equipe      │
│              /n8n-backup · /n8n-health · /n8n-failures                        │
│   workflows/backups/  (snapshot antes de mutar)                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Decomposição em fases (build order)

Cada fase é entregável e testável; a Fase 0 destrava as demais.

| Fase | Entregável | Depende de |
|------|-----------|-----------|
| **0 — Fundação** | Postgres (schema) + esqueleto Next.js control-service + `provisioning_id`/`update_token` baked no kit (kit-builder gera `.equipe/identity.json` + zip nomeado) | — |
| **1 — Entrada hub.la + painel** | `/api/webhook/hubla` (token+idempotência, `member_added/removed`) · `/api/solicitar` (IP) · `/api/provision` faseado · painel Next.js (form → stepper → download) | Fase 0 |
| **2 — Governança do kit** | `preferencias.json` + gate duplo + `/configurar` · `credenciais/` · `/integrar-api` · `/promover` (fluxo isolado) · portar `/n8n-backup|health|failures` + checklist | — (paralela à 1) |
| **3 — Update mensal** | `/api/atualizar` (manifesto) + `updates_registry` + comando `/atualizar-equipe` (aplica via fluxo isolado) | Fases 0 + 2 |
| **4 — Limites por plano** | enforcement no `/api/provision` (conta provisions do mês vs limite do plano; null=ilimitado) | Fases 0 + 1 |

> O primeiro plano de implementação cobre **Fase 0 + 1** (a fundação + entrada/painel), que define o contrato que o resto consome. Fases 2-4 ganham planos próprios depois.
>
> **Prioridade (decisão do dono, 2026-06-17):** o valor do produto está no **client-kit** — gates + harness + memory de n8n **perfeitos** (o 0,8%). A **Fase 2 (governança do kit) lidera**. Não confundir escopos: provisionar infra de teste pro nosso control-service **não** é dev-task; provisão de serviços é capacidade de *runtime* do `/n8n-ops` na Railway do usuário (§6.8).

---

## 5. Princípios não-negociáveis herdados

Destilados de `cliente-a` + `automacoes-n8n` (referência; NÃO modificar) e já parcialmente presentes no kit:

1. **Operador único `/n8n-ops` (Nova)** com classificação de risco: 🟢 auto (list/get/search/health) · 🟡 log (create inativo, test credential) · 🔴 aprovação (execute/activate/deactivate) · ⛔ deny (delete).
2. **Gates reais** em `.claude/settings.json` (`ask` p/ mutação, `deny` p/ delete) + hooks `audit-n8n-mutation.sh` (pre+post) e `n8n-check.sh` (valida instância+token).
3. **Backup antes de mutar:** snapshot `workflows/backups/<id>__<slug>__<UTC>.json` antes de qualquer update/deactivate/delete. Sem backup = aborta.
4. **MCP native-first:** `mcp__n8n-native__*` > `mcp__n8n-api__*`; `validate_workflow` obrigatório; pinned data via `prepare_test_pin_data`+`test_workflow`.
5. **Naming `[Categoria] Nome`** + **Error Trigger** (`settings.errorWorkflow`) obrigatório p/ ativar + tags `status:prod|test`.
6. **Validação só conta E2E real** — `--dry-run`/pin dão falso positivo.
7. **Teste isolado p/ integração de risco** — copia o fluxo, roteia por identificador de teste, valida isolado, só então toca produção.
8. **Push/deploy/Railway = operação sensível** — para e confirma com o usuário.

---

## 6. Especificação por subsistema

### 6.1 Control Service (Next.js fullstack + Postgres)

**Decisão de stack:** uma única app **Next.js (App Router)** rodando como serviço Node de longa duração na Railway em `<control>.<SEU-DOMINIO>`. Route handlers (`app/api/**/route.ts`) implementam a API; importam as libs de provisão **já validadas** (`control-plane/provisioner/railway-provision.mjs`, `kit-builder.mjs`, `wire-kit.mjs`) **sem reescrevê-las**. Postgres acessado via `pg` (leve, sem ORM pesado; migrations = arquivos SQL versionados). A provisão de longa duração roda como task assíncrona in-process, persistindo o estado de fases no Postgres; o painel faz poll. _(Alternativa considerada: Next painel + NestJS API separados. Rejeitada para Fase 0-1 por adicionar um serviço sem ganho; caminho de escala = extrair um worker, como já comentado no `server.mjs` atual.)_

**Rotas:**

| Rota | Método | Auth | Função |
|------|--------|------|--------|
| `/api/webhook/hubla` | POST | `x-hubla-token` == env `HUBLA_WEBHOOK_TOKEN` + dedupe `x-hubla-idempotency` | Ingestão de eventos hub.la → upsert `buyers` |
| `/api/solicitar` | POST | — (público) | Registra solicitação + IP em `provision_requests` **antes** do provision; roda o gate de assinante e devolve `authorized` |
| `/api/provision` | POST | gate (buyer whitelisted + dentro do limite) | Inicia provisão faseada em background; devolve `provision_id` |
| `/api/status/:id` | GET | — | Devolve `{ phases: [...], state, n8n_url?, download_url? }` |
| `/api/atualizar` | POST | `Authorization: Bearer <update_token>` | Devolve manifesto de update do mês (ou 304) |
| `/api/download/:token` | GET | token one-time | Serve `equipe_invisivel_{slug}.zip` (uso único, depois apaga) |

**Webhook hub.la (contrato confirmado — docs v2, `hubla.gitbook.io`):**
- Envelope: `{ "type": "<evento>", "version": "2.0.0", "event": { ... } }`.
- **Entra na whitelist:** `customer.member_added` (`event.subscription.status="active"`). Fallback: `invoice.payment_succeeded`.
- **Sai da whitelist:** `customer.member_removed` / `subscription.deactivated` / `invoice.refunded` / `invoice.payment_failed`.
- **Identidade do comprador:** `event.user.email` (chave), `firstName`/`lastName`, `document` (CPF), `phone`, `id`; produto em `event.product.id`/`name`; assinatura em `event.subscription.id`/`status`.
- **Auth:** comparar header `x-hubla-token` com `HUBLA_WEBHOOK_TOKEN`; deduplicar por `x-hubla-idempotency` (coluna/tabela de idempotência). HTTPS obrigatório. **Sem IP allowlist** (D6).
- **A confirmar via webhook real** (regra E2E-only): valores enumerados literais de `status`/`type`/`paymentMethod` e os `type` exatos dos grupos Lead/Parcelamento/Reembolso (a doc tipa como `string`). Capturar no primeiro evento de teste no painel do dono.

**Schema Postgres (DDL resumido):**

```sql
-- comprador (fonte de verdade; alimentada só por webhook)
CREATE TABLE buyers (
  provisioning_id   TEXT PRIMARY KEY,           -- ULID
  email             TEXT UNIQUE NOT NULL,
  nome              TEXT,
  plano             TEXT NOT NULL DEFAULT 'default',
  status            TEXT NOT NULL DEFAULT 'whitelisted', -- whitelisted|provisioned|canceled
  hubla_user_id     TEXT,
  hubla_subscription_id TEXT,
  n8n_url           TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- toda tentativa de provisão (mesmo gate negado/erro) — rastro de IP + base do limite
CREATE TABLE provision_requests (
  id            BIGSERIAL PRIMARY KEY,
  request_ip    TEXT,
  email         TEXT,
  project_name  TEXT,
  user_agent    TEXT,
  gate_result   TEXT,                            -- authorized|nao_assinante|limite_excedido|...
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1 linha por provisão concluída/iniciada (controle de execução + estado de fases)
CREATE TABLE provisions (
  id            TEXT PRIMARY KEY,                -- provision_id (ULID)
  buyer_id      TEXT REFERENCES buyers(provisioning_id),
  request_ip    TEXT,
  project_name  TEXT,
  slug          TEXT,
  n8n_url       TEXT,
  kit_version   TEXT,
  phases        JSONB NOT NULL,                  -- [{name,status,started_at,ended_at,error}]
  state         TEXT NOT NULL,                   -- ex: infra.creating | ready | error.kit
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- idempotência de webhook
CREATE TABLE hubla_events (
  idempotency_key TEXT PRIMARY KEY,
  type            TEXT,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- registro de updates mensais (fonte do /api/atualizar)
CREATE TABLE updates_registry (
  version         TEXT PRIMARY KEY,              -- ex: 2026-07
  artifacts       JSONB NOT NULL,                -- { workflows:[], knowledge:[], skills:[], changelog }
  min_kit_version TEXT,
  published_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**`provisioning_id` + `update_token`:**
- `provisioning_id` = ULID, gerado no provision; chave do `buyers`/kit.
- `update_token` = `base64url(HKDF-SHA256(MASTER_SECRET, salt=provisioning_id, info="equipe-invisivel/update"))`. Opaco, vai no kit (`.equipe/identity.json`). O server **revalida derivando** — não guarda segredo reversível no banco. (Distinto do `x-hubla-token`, que é o segredo de entrada da hub.la.)

**Máquina de fases (espelha `cliente-b/plataforma/genio/lib/provision-state.mjs`):**
```
PHASES = ['solicitacao', 'infra', 'dominio', 'setup', 'licenca', 'kit', 'pronto']
```
Mapeamento aos passos que **já existem** em `railway-provision.mjs`:
- `solicitacao` → registro `provision_requests` + gate
- `infra` → `projectCreate` + `templateDeployV2` (n8n+worker+postgres+redis) + poll deploy
- `dominio` → `serviceDomainCreate` + `setN8nEnv`
- `setup` → `setupN8nInstance`: owner + api-key + mcp-token
- `licenca` → license community (registro + ativação via email-worker; non-fatal)
- `kit` → `buildKitZip` → `equipe_invisivel_{slug}.zip`
- `pronto` → download_url one-time

Cada fase: `{name, status: pending|running|done|error, started_at, ended_at, error}`. `markPhase()` persiste no `provisions.phases`. **Token Railway nunca entra em `phases`/log/banco.**

**Limites por plano (Fase 4):** const `PLAN_LIMITS = { default: null }` (null=ilimitado). No `/api/provision`: conta `provisions` do buyer no mês corrente; se `>= limite` → `429` + `gate_result=limite_excedido`. `/api/atualizar` é gated só por assinatura **ativa** (status do buyer), não por contagem.

### 6.2 Frontend Panel (Next.js @ <control>.<SEU-DOMINIO>)

**Visual (do mockup aprovado):** tema escuro (card quase-preto sobre fundo gradiente lavanda/violeta), accent violeta (`#7c5cff`-ish), cantos arredondados, bordas sutis. **Stepper numerado** (círculos com número, conectados por linha; ativo preenchido em violeta) + card de conteúdo + navegação. Topbar com logo "Equipe Invisível".

**Fluxo (2 telas + final):**
1. **Form** (card escuro, igual ao mockup): campos **Nome do projeto** · **Email de compra** · **Railway Account Token** (`password`, com hint: `railway.com/account/tokens`) · _Opções avançadas_ → Workspace ID (opcional). Botão "Criar minha Equipe".
   - On submit → `POST /api/solicitar` (registra IP + roda gate). Se `403`/`limite_excedido` → mensagem clara, não avança. Se OK → `POST /api/provision` → recebe `provision_id` → transição para a tela 2.
2. **Stepper de fases** (o coração do estilo Nexo): renderiza as `PHASES` como passos numerados com ✓ (done) / ⏳ (running, animado) / ✗ (error inline). Labels leigos:
   - `infra` → "Provisionando seu n8n (pode levar alguns minutos)"
   - `dominio` → "Configurando seu endereço"
   - `setup` → "Criando seu acesso"
   - `licenca` → "Ativando licença"
   - `kit` → "Gerando seu client-kit (`equipe_invisivel_{projeto}.zip`)"
   - Poll `GET /api/status/:id` a cada ~3s.
3. **Pronto** — mostra: URL do n8n + login (email/senha do owner, "anote!") + **botão de download** do `equipe_invisivel_{slug}.zip` + instrução: "descompacte, abra no Claude Code, digite `/n8n-ops`".

> O `control-plane/onboarding/index.html` atual (vanilla, validado) serve de referência funcional; o painel Next.js reimplementa o mesmo contrato com o stepper rico e o visual do mockup.

### 6.3 Client-kit — identidade baked (kit-builder)

`kit-builder.mjs` ganha 2 passos:
- Grava `.equipe/identity.json`: `{ provisioning_id, email, plano, control_url: "https://<control>.<SEU-DOMINIO>", update_token, kit_version }`.
- Grava `.equipe/version.json`: `{ kit_version, applied_updates: [] }`.
- Zip nomeado `equipe_invisivel_{slug}.zip` (slug do nome do projeto). `/api/download` serve com esse `content-disposition`.
- `.equipe/` entra no `.gitignore` do kit (identidade do comprador não vaza se ele versionar o kit).

Após `provision()` retornar, o server grava o registro em `provisions`/`buyers` (n8n_url, kit_version), e atualiza `buyers.status=provisioned`.

### 6.4 Client-kit — `preferencias.json` (gate de linguagem)

Arquivo na raiz do kit:
```json
{
  "preenchido": false,
  "idioma": "pt-BR",
  "nivel_linguagem": null,   // "extremo" | "nocao" | "tecnico"
  "autonomia": null,         // "pergunta_sempre" | "equilibrado" | "age_sozinha"
  "nome_negocio": null
}
```
- **Gate duplo:** o topo de `client-kit/CLAUDE.md` (Claude) **e** `client-kit/AGENTS.md` (Codex — novo arquivo) instrui: "se `preferencias.json.preenchido != true`, rode `/configurar` antes de qualquer ação".
- **Reforço por hook** (`PreToolUse` sobre tools `mcp__n8n-*`): se `preenchido=false`, bloqueia com mensagem "rode `/configurar` primeiro". Garante que não é só boa vontade.
- **Wizard `/configurar`** (e auto-trigger no primeiro `/n8n-ops`): 3 perguntas via `AskUserQuestion` (nível de linguagem; autonomia; nome do negócio) → grava `preenchido=true`.
- **Efeito:** `nivel_linguagem` governa **como** a Nova explica (templates de tradução por nível — ex: "extremo" nunca mostra ID/expressão crua sem analogia; "tecnico" mostra). `autonomia` modula a tagarelice do gate 🔴 — **sem burlar** `ask`/`deny` do harness (segurança é física).

### 6.5 Client-kit — `credenciais/` (intake de chaves)

Espelha o precedente dos repos (`.txt` com marcadores + "como obter"). Fluxo quando uma integração precisa de chave:
1. Nova detecta credencial faltante → gera `credenciais/<servico>.txt` a partir de template (marcadores `CHAVE:` / `REPLACE_WITH_X` + passo-a-passo "como obter", no nível de linguagem do user).
2. Nova avisa o user pra preencher e dar "pronto".
3. User preenche → Nova **lê** → cria a cred no n8n via `mcp__n8n-api__n8n_create_credential` (schema certo via `n8n_get_credential_schema`) → **zera o valor** no `.txt` (mantém só o nome + log) ou move pra `credenciais/_done/`.
4. `credenciais/` é **gitignored**; valor nunca commitado, nunca sai da máquina.

### 6.6 Client-kit — fluxo de mudança governado

- **`/integrar-api <serviço>`**: `tech-search` da doc → mapeia as rotas usadas na operação → cria **1 workflow de teste por rota** (`[Teste] <serviço> <rota>`) → **pinned data** → pede cred via `/credenciais` → **valida E2E real** → backup → relatório. **Nada toca produção.**
- **`/promover`** (o **fluxo isolado/completo**, oferecido em **cada** mudança): **Duplicar** (cópia do workflow de prod) → **Isolar** (tag `status:test`, roteia por identificador de teste, prod intacto) → **Testar até 100%** (pinned + execução real até verde) → **Backup** (snapshot do prod atual) → **Promover** (aplica no prod, tag `status:prod`, garante `errorWorkflow`) → audit log. A Nova sempre pergunta: **isolado** (testa cópia, promove só com 100%) ou **completo** (aplica direto, só p/ trivial).
- **Portar** `/n8n-backup`, `/n8n-health`, `/n8n-failures` (curl+jq read-only, já existem em `cliente-a`/`automacoes-n8n`) para o kit.
- **Embarcar** o `new-workflow-checklist` (de `automacoes-n8n/infra/templates`) como gate de ativação.

### 6.7 Client-kit — `/atualizar-equipe` + distribuição mensal

- **`/atualizar-equipe`**: lê `.equipe/identity.json` → `POST /api/atualizar` (`Bearer update_token`) → recebe `{ version, workflows[], knowledge[], skills[], changelog, min_kit_version }`. Se `version` já em `applied_updates` → "já está atualizado". Senão: mostra o `changelog` no nível de linguagem do user → para cada workflow novo/alterado, roda o **fluxo isolado (§6.6)** → atualiza `knowledge/` + `skills/` locais → grava `version` em `.equipe/version.json`. Idempotente, com backup. **Token Railway do comprador nunca sai da máquina dele.**
- **Fonte server-side:** `updates_registry` + artefatos versionados no `control-plane/templates-catalog/` (já existe o `isaque-v1`).

### 6.8 Client-kit — n8n-ops Infra (serviços extras na Railway do usuário)

Capacidade de **runtime** do `/n8n-ops` (não é dev-task nossa): quando uma automação do usuário precisa de infra além do n8n (ex: Postgres/Redis próprio, um worker, um banco pra uma automação), a Nova pode **provisionar serviços extras na Railway do próprio usuário**, sob demanda, reusando as libs de provisão generalizadas (`railway-provision.mjs`).

- **Token Railway via `/credenciais` (§6.5)** — nunca persistido no nosso servidor; vive só na máquina do usuário (mesma fronteira dos tokens n8n). A Nova pede o Account Token quando precisa, usa, e não guarda em lugar inseguro.
- **Governado igual a tudo:** criar/alterar serviço na Railway é 🔴 (aprovação) — apresenta efeito + custo estimado + confirma; registra o que foi criado; nunca cria infra "às cegas".
- **Escopo:** day-to-day do usuário (a infra que as automações dele exigem). **Não** se confunde com a infra do nosso control-service (essa é problema nosso, no nosso Railway/banco — escopos separados).

---

## 7. Segurança e segredos

- **Nunca persistir** token Railway / n8n API / n8n MCP do comprador (só closure in-flight). Já é o comportamento atual — manter.
- `MASTER_SECRET`, `HUBLA_WEBHOOK_TOKEN`, `LICENSE_WORKER_SECRET`, `DATABASE_URL` → env do serviço Railway, nunca no git (`.env.example` só com placeholders).
- `.equipe/` e `credenciais/` gitignored no kit.
- **Secret gate antes de QUALQUER push** (regra do projeto — já vazou 2x): `git grep -lE` dos padrões sensíveis no repo inteiro, exigir **0**, antes de qualquer `git push`. `git push`/`gh` = operação sensível (confirmar).
- Webhook: comparar `x-hubla-token` em tempo constante; dedupe por idempotência (anti-replay parcial); HTTPS.

---

## 8. Estratégia de teste (E2E-only é lei)

- **Manter** os testes existentes: `test-gate.mjs` (12), `test-server.mjs` (13), `test-wire.mjs` (8), `import-template --self-test`, email-worker `test-extract.mjs` (6).
- **Novos (unit/integração):** parser de webhook hub.la (envelope v2, eventos add/remove, idempotência); derivação `update_token` (HKDF determinístico); máquina de fases (`markPhase` transições); gate de limite por plano; gate de `preferencias.json` (hook bloqueia com `preenchido=false`).
- **E2E real (conta a sério):** webhook hub.la real (compra de teste no painel → captura `x-hubla-token`/`x-hubla-idempotency` + corpo); provision faseado contra Railway de teste; `/atualizar-equipe` aplicando um update fictício via fluxo isolado num n8n real. `--dry-run`/self-report **não** contam.

---

## 9. Itens a confirmar E2E (não bloqueiam o plano)

1. Valores enumerados literais (`status`, `type`, `paymentMethod`) e `type` exatos dos grupos Lead/Parcelamento/Reembolso da hub.la → capturar no 1º webhook real.
2. Confirmar a regra de webhook hub.la está em **v2.0.0** (existe legado v1 com shape diferente).
3. Como o comprador chega ao painel (link na página de obrigado / email de entrega da hub.la) — confirmar o caminho no painel do dono.
4. Deletar a instância Railway de teste "Smoke Teste" (pendência pré-existente).

---

## 10. Fora de escopo (YAGNI por enquanto)

- API REST de leitura da hub.la (não existe pública; modelo é 100% webhook).
- Reconciliação por polling (banco é a fonte de verdade via eventos).
- Multi-instância / topologia Cloudflare em escala (caminho de escala documentado, não construído agora).
- Cobrança/billing próprio (a hub.la é o checkout).
- Painel admin de métricas (observatory) — fase futura.
