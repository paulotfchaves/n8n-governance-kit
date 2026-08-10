# n8n-governance-kit — Control Service + Governed Client-kit (Design Spec)

- **Date:** 2026-06-17
- **Status:** Approved for planning (writing-plans)
- **Author:** Paulo Chaves (with Claude Code)
- **Scope:** Evolve the current pipeline (E2E-validated provision) into a complete product: phased provisioning panel + control database + hub.la entry + governed monthly update + client-kit with n8n governance 100% operable "without opening n8n".

---

## 1. Context and objective

n8n-governance-kit provisions, for a **non-technical user**, their own n8n on Railway (their account, via Account Token) + delivers a **client-kit** ready for Claude Code / Codex, with the governed agent `/n8n-ops` (Nova). The provisioning pipeline was already **E2E validated on 2026-06-17** against real Railway/n8n/Cloudflare.

Today the buyer identity is just an **email in an `allowlist.txt`** — no database, no provisioning ID, no automatic entry (hub.la), no limits, no update route. The 3 tokens (Railway, n8n API, n8n MCP) live only in memory (good — keep it that way).

This spec closes those gaps while maintaining the two product red lines:
1. **Buyer's Railway/n8n token is never persisted** (only lives in the in-flight closure).
2. **n8n governance is physical** (harness `ask`/`deny` gates + audit hooks), not persona good-will.

### Products (operator's)

1. **Access to client-kit + auto-provisioned n8n** on the buyer's Railway account (via Account Token) + base workflows.
2. **Monthly update** of workflows/integrations via `/atualizar-equipe` command, hitting an authenticated route.
3. **Client-kit provisioning limit per month**, per subscription type (default: unlimited for all).

---

## 2. Locked decisions

| # | Decision | Choice |
|---|---------|---------|
| D1 | hub.la entry → whitelist | **hub.la webhook/postback** (event-driven; database is the source of truth — no public read REST API) |
| D2 | Control-service stack + database | **Railway + Postgres**; panel in **Next.js** (App Router, fullstack) at `<YOUR-DOMAIN>` |
| D3 | Monthly update mechanism | **Versioned manifest + governed local import** (kit applies via n8n MCP in isolated flow; Railway token never leaves buyer's machine) |
| D4 | `preferencias.json` | **3 language levels + proactivity field** |
| D5 | `/atualizar` route auth | **`provisioning_id` + opaque `update_token`** (HKDF-derived from a master secret; database does not store reversible secret) |
| D6 | hub.la webhook auth | **`x-hubla-token` (shared secret in header)** + dedup by `x-hubla-idempotency`. **No IP allowlist.** |
| D7 | Panel | **Numbered stepper style (genio/Nexo)**, dark theme + violet accent (see §6.2). Panel **standalone** (hub.la has no app embed like Nexo/Nuvemshop); buyer arrives via post-purchase link. |

### Confirmed assumptions

- "Execution control / limit" = **number of kit provisioning runs per month** (not workflow executions in the client's n8n).
- The **client's** `AGENTS.md` now lives inside `client-kit/` (the root one stays the operator's). Codex and Claude read the same `preferencias.json` gate.

---

## 3. Architecture

```
hub.la (purchase approved)
   │  POST webhook v2  { type, version:"2.0.0", event:{...} }   header: x-hubla-token, x-hubla-idempotency
   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ CONTROL SERVICE — Next.js (App Router) @ <YOUR-DOMAIN> · Railway │
│                                                                              │
│  Routes (app/api):                             Postgres (Railway):           │
│   POST /api/webhook/hubla   ── validate token ─▶  buyers                      │
│   POST /api/solicitar       ── log IP ─────────▶  provision_requests          │
│   POST /api/provision       ── phased ─────────▶  provisions (phases jsonb)   │
│   GET  /api/status/:id      ── poll ───────────▶  updates_registry            │
│   POST /api/atualizar       ── Bearer token ───▶                              │
│   GET  /api/download/:token ── one-time ───────                               │
│                                                                              │
│  Reuses validated libs (control-plane/provisioner/*.mjs):                    │
│   railway-provision.mjs · kit-builder.mjs · wire-kit.mjs                     │
│   → Railway token only in the in-flight closure, NEVER in DB/log             │
└─────────────────────────────────────────────────────────────────────────────┘
   │  zip: equipe_invisivel_{slug}.zip  (one-time download)
   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ CLIENT-KIT (buyer's zip · AIOX-free · governed)                              │
│   preferencias.json   (Claude AND Codex read before acting — dual gate)      │
│   .equipe/identity.json  { provisioning_id, email, plano, control_url,       │
│                            update_token }   + version.json                   │
│   .claude/  /n8n-ops (Nova) + settings(ask/deny) + hooks + n8n skills        │
│   credenciais/   (intake .txt → creates cred in n8n → clears value)         │
│   commands:  /configurar · /integrar-api · /promover · /atualizar-equipe     │
│              /n8n-backup · /n8n-health · /n8n-failures                       │
│   workflows/backups/  (snapshot before mutating)                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Phase breakdown (build order)

Each phase is deliverable and testable; Phase 0 unblocks the others.

| Phase | Deliverable | Depends on |
|-------|-----------|-----------|
| **0 — Foundation** | Postgres (schema) + Next.js control-service skeleton + `provisioning_id`/`update_token` baked in the kit (kit-builder generates `.equipe/identity.json` + named zip) | — |
| **1 — hub.la entry + panel** | `/api/webhook/hubla` (token+idempotency, `member_added/removed`) · `/api/solicitar` (IP) · `/api/provision` phased · Next.js panel (form → stepper → download) | Phase 0 |
| **2 — Kit governance** | `preferencias.json` + dual gate + `/configurar` · `credenciais/` · `/integrar-api` · `/promover` (isolated flow) · port `/n8n-backup|health|failures` + checklist | — (parallel to 1) |
| **3 — Monthly update** | `/api/atualizar` (manifest) + `updates_registry` + `/atualizar-equipe` command (applies via isolated flow) | Phases 0 + 2 |
| **4 — Plan limits** | enforcement in `/api/provision` (counts monthly provisions vs plan limit; null=unlimited) | Phases 0 + 1 |

> The first implementation plan covers **Phase 0 + 1** (the foundation + entry/panel), which defines the contract that the rest consumes. Phases 2-4 get their own plans later.
>
> **Priority (operator decision, 2026-06-17):** the product value is in the **client-kit** — n8n gates + harness + memory **perfected** (the 0.8%). **Phase 2 (kit governance) leads**. Do not mix scopes: provisioning test infra for our control-service is **not** a dev-task; service provisioning is a *runtime* capability of `/n8n-ops` on the user's Railway (§6.8).

---

## 5. Inherited non-negotiable principles

Distilled from private reference repos (client A / client B) (reference; DO NOT modify) and already partially present in the kit:

1. **Single operator `/n8n-ops` (Nova)** with risk classification: 🟢 auto (list/get/search/health) · 🟡 log (create inactive, test credential) · 🔴 approval (execute/activate/deactivate) · ⛔ deny (delete).
2. **Real gates** in `.claude/settings.json` (`ask` for mutation, `deny` for delete) + hooks `audit-n8n-mutation.sh` (pre+post) and `n8n-check.sh` (validates instance+token).
3. **Backup before mutating:** snapshot `workflows/backups/<id>__<slug>__<UTC>.json` before any update/deactivate/delete. No backup = abort.
4. **MCP native-first:** `mcp__n8n-native__*` > `mcp__n8n-api__*`; `validate_workflow` mandatory; pinned data via `prepare_test_pin_data`+`test_workflow`.
5. **Naming `[Category] Name`** + **Error Trigger** (`settings.errorWorkflow`) required to activate + tags `status:prod|test`.
6. **Validation only counts as real E2E** — `--dry-run`/pin give false positives.
7. **Isolated test for risk integrations** — copy the flow, route by test identifier, validate in isolation, only then touch production.
8. **Push/deploy/Railway = sensitive operation** — stop and confirm with the user.

---

## 6. Subsystem specification

### 6.1 Control Service (Next.js fullstack + Postgres)

**Stack decision:** a single **Next.js (App Router)** app running as a long-lived Node service on Railway at `<YOUR-DOMAIN>`. Route handlers (`app/api/**/route.ts`) implement the API; they import the **already validated** provisioning libs (`control-plane/provisioner/railway-provision.mjs`, `kit-builder.mjs`, `wire-kit.mjs`) **without rewriting them**. Postgres accessed via `pg` (lightweight, no heavy ORM; migrations = versioned SQL files). Long-running provisioning runs as an in-process async task, persisting phase state to Postgres; the panel polls. _(Alternative considered: Next panel + separate NestJS API. Rejected for Phase 0-1 as it adds a service with no gain; scaling path = extract a worker, as already noted in the current `server.mjs`.)_

**Routes:**

| Route | Method | Auth | Function |
|------|--------|------|--------|
| `/api/webhook/hubla` | POST | `x-hubla-token` == env `HUBLA_WEBHOOK_TOKEN` + dedup `x-hubla-idempotency` | hub.la event ingestion → upsert `buyers` |
| `/api/solicitar` | POST | — (public) | Logs request + IP in `provision_requests` **before** provisioning; runs the subscriber gate and returns `authorized` |
| `/api/provision` | POST | gate (buyer whitelisted + within limit) | Starts phased provision in background; returns `provision_id` |
| `/api/status/:id` | GET | — | Returns `{ phases: [...], state, n8n_url?, download_url? }` |
| `/api/atualizar` | POST | `Authorization: Bearer <update_token>` | Returns the month's update manifest (or 304) |
| `/api/download/:token` | GET | one-time token | Serves `equipe_invisivel_{slug}.zip` (single use, then deletes) |

**hub.la webhook (contract confirmed — v2 docs, `hubla.gitbook.io`):**
- Envelope: `{ "type": "<event>", "version": "2.0.0", "event": { ... } }`.
- **Joins whitelist:** `customer.member_added` (`event.subscription.status="active"`). Fallback: `invoice.payment_succeeded`.
- **Leaves whitelist:** `customer.member_removed` / `subscription.deactivated` / `invoice.refunded` / `invoice.payment_failed`.
- **Buyer identity:** `event.user.email` (key), `firstName`/`lastName`, `document`, `phone`, `id`; product in `event.product.id`/`name`; subscription in `event.subscription.id`/`status`.
- **Auth:** compare header `x-hubla-token` with `HUBLA_WEBHOOK_TOKEN`; deduplicate by `x-hubla-idempotency` (idempotency column/table). HTTPS mandatory. **No IP allowlist** (D6).
- **To confirm via real webhook** (E2E-only rule): literal enumerated values of `status`/`type`/`paymentMethod` and the exact `type` values for Lead/Installment/Refund groups (the doc types them as `string`). Capture on the first test event in the operator's panel.

**Postgres schema (summarized DDL):**

```sql
-- buyer (source of truth; fed only by webhook)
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

-- every provisioning attempt (even gate-denied/error) — IP trail + limit base
CREATE TABLE provision_requests (
  id            BIGSERIAL PRIMARY KEY,
  request_ip    TEXT,
  email         TEXT,
  project_name  TEXT,
  user_agent    TEXT,
  gate_result   TEXT,                            -- authorized|nao_assinante|limite_excedido|...
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1 row per completed/started provision (execution control + phase state)
CREATE TABLE provisions (
  id            TEXT PRIMARY KEY,                -- provision_id (ULID)
  buyer_id      TEXT REFERENCES buyers(provisioning_id),
  request_ip    TEXT,
  project_name  TEXT,
  slug          TEXT,
  n8n_url       TEXT,
  kit_version   TEXT,
  phases        JSONB NOT NULL,                  -- [{name,status,started_at,ended_at,error}]
  state         TEXT NOT NULL,                   -- e.g.: infra.creating | ready | error.kit
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- webhook idempotency
CREATE TABLE hubla_events (
  idempotency_key TEXT PRIMARY KEY,
  type            TEXT,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- monthly update registry (source for /api/atualizar)
CREATE TABLE updates_registry (
  version         TEXT PRIMARY KEY,              -- e.g.: 2026-07
  artifacts       JSONB NOT NULL,                -- { workflows:[], knowledge:[], skills:[], changelog }
  min_kit_version TEXT,
  published_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**`provisioning_id` + `update_token`:**
- `provisioning_id` = ULID, generated at provisioning time; key for `buyers`/kit.
- `update_token` = `base64url(HKDF-SHA256(MASTER_SECRET, salt=provisioning_id, info="equipe-invisivel/update"))`. Opaque, goes in the kit (`.equipe/identity.json`). The server **revalidates by deriving** — it does not store a reversible secret in the database. (Distinct from `x-hubla-token`, which is the hub.la entry secret.)

**Phase machine (mirrors `provision-state.mjs` logic from the private reference repo):**
```
PHASES = ['solicitacao', 'infra', 'dominio', 'setup', 'licenca', 'kit', 'pronto']
```
Mapping to steps that **already exist** in `railway-provision.mjs`:
- `solicitacao` → `provision_requests` record + gate
- `infra` → `projectCreate` + `templateDeployV2` (n8n+worker+postgres+redis) + deploy poll
- `dominio` → `serviceDomainCreate` + `setN8nEnv`
- `setup` → `setupN8nInstance`: owner + api-key + mcp-token
- `licenca` → community license (registration + activation via email-worker; non-fatal)
- `kit` → `buildKitZip` → `equipe_invisivel_{slug}.zip`
- `pronto` → one-time download_url

Each phase: `{name, status: pending|running|done|error, started_at, ended_at, error}`. `markPhase()` persists to `provisions.phases`. **Railway token never enters `phases`/log/database.**

**Plan limits (Phase 4):** const `PLAN_LIMITS = { default: null }` (null=unlimited). In `/api/provision`: counts buyer `provisions` in the current month; if `>= limit` → `429` + `gate_result=limite_excedido`. `/api/atualizar` is gated only by **active** subscription (buyer status), not by count.

### 6.2 Frontend Panel (Next.js @ <YOUR-DOMAIN>)

**Visual (from approved mockup):** dark theme (near-black card over lavender/violet gradient background), violet accent (`#7c5cff`-ish), rounded corners, subtle borders. **Numbered stepper** (circles with number, connected by line; active filled in violet) + content card + navigation. Topbar with "n8n-governance-kit" logo.

**Flow (2 screens + final):**
1. **Form** (dark card, matching mockup): fields **Project name** · **Purchase email** · **Railway Account Token** (`password`, with hint: `railway.com/account/tokens`) · _Advanced options_ → Workspace ID (optional). "Create my Kit" button.
   - On submit → `POST /api/solicitar` (logs IP + runs gate). If `403`/`limite_excedido` → clear message, does not advance. If OK → `POST /api/provision` → receives `provision_id` → transition to screen 2.
2. **Phase stepper** (the heart of the Nexo style): renders `PHASES` as numbered steps with ✓ (done) / ⏳ (running, animated) / ✗ (error inline). Plain-language labels:
   - `infra` → "Provisioning your n8n (may take a few minutes)"
   - `dominio` → "Setting up your address"
   - `setup` → "Creating your access"
   - `licenca` → "Activating license"
   - `kit` → "Generating your client-kit (`equipe_invisivel_{project}.zip`)"
   - Poll `GET /api/status/:id` every ~3s.
3. **Ready** — shows: n8n URL + login (owner email/password, "make a note!") + **download button** for `equipe_invisivel_{slug}.zip` + instruction: "unzip, open in Claude Code, type `/n8n-ops`".

> The current `control-plane/onboarding/index.html` (vanilla, validated) serves as a functional reference; the Next.js panel reimplements the same contract with the rich stepper and the mockup visual.

### 6.3 Client-kit — identity baked in (kit-builder)

`kit-builder.mjs` gains 2 steps:
- Writes `.equipe/identity.json`: `{ provisioning_id, email, plano, control_url: "https://<YOUR-DOMAIN>", update_token, kit_version }`.
- Writes `.equipe/version.json`: `{ kit_version, applied_updates: [] }`.
- Zip named `equipe_invisivel_{slug}.zip` (slug from project name). `/api/download` serves with that `content-disposition`.
- `.equipe/` is added to the kit's `.gitignore` (buyer identity does not leak if they version the kit).

After `provision()` returns, the server writes the record to `provisions`/`buyers` (n8n_url, kit_version), and updates `buyers.status=provisioned`.

### 6.4 Client-kit — `preferencias.json` (language gate)

File at the kit root:
```json
{
  "preenchido": false,
  "idioma": "pt-BR",
  "nivel_linguagem": null,   // "extremo" | "nocao" | "tecnico"
  "autonomia": null,         // "pergunta_sempre" | "equilibrado" | "age_sozinha"
  "nome_negocio": null
}
```
- **Dual gate:** the top of `client-kit/CLAUDE.md` (Claude) **and** `client-kit/AGENTS.md` (Codex — new file) instructs: "if `preferencias.json.preenchido != true`, run `/configurar` before any action".
- **Hook enforcement** (`PreToolUse` on `mcp__n8n-*` tools): if `preenchido=false`, blocks with message "run `/configurar` first". Ensures it is not just persona good-will.
- **Wizard `/configurar`** (and auto-trigger on first `/n8n-ops`): 3 questions via `AskUserQuestion` (language level; autonomy; business name) → writes `preenchido=true`.
- **Effect:** `nivel_linguagem` governs **how** Nova explains (translation templates by level — e.g.: "extremo" never shows raw IDs/expressions without an analogy; "tecnico" shows them). `autonomia` modulates the 🔴 gate verbosity — **without bypassing** `ask`/`deny` in the harness (security is physical).

### 6.5 Client-kit — `credenciais/` (key intake)

Mirrors the precedent from the reference repos (`.txt` with markers + "how to obtain"). Flow when an integration needs a key:
1. Nova detects missing credential → generates `credenciais/<service>.txt` from template (markers `CHAVE:` / `REPLACE_WITH_X` + step-by-step "how to obtain", in the user's language level).
2. Nova alerts the user to fill it in and say "done".
3. User fills it in → Nova **reads** → creates the credential in n8n via `mcp__n8n-api__n8n_create_credential` (correct schema via `n8n_get_credential_schema`) → **clears the value** in the `.txt` (keeps only the name + log) or moves to `credenciais/_done/`.
4. `credenciais/` is **gitignored**; the value is never committed and never leaves the machine.

### 6.6 Client-kit — governed change flow

- **`/integrar-api <service>`**: `tech-search` of the doc → maps the routes used in the operation → creates **1 test workflow per route** (`[Test] <service> <route>`) → **pinned data** → requests credential via `/credenciais` → **validates real E2E** → backup → report. **Nothing touches production.**
- **`/promover`** (the **isolated/complete flow**, offered with **every** change): **Duplicate** (copy of the prod workflow) → **Isolate** (tag `status:test`, route by test identifier, prod untouched) → **Test to 100%** (pinned + real execution until green) → **Backup** (snapshot of current prod) → **Promote** (apply to prod, tag `status:prod`, ensure `errorWorkflow`) → audit log. Nova always asks: **isolated** (tests copy, promotes only at 100%) or **complete** (applies directly, only for trivial changes).
- **Port** `/n8n-backup`, `/n8n-health`, `/n8n-failures` (curl+jq read-only, already exist in client reference repos) to the kit.
- **Embed** the `new-workflow-checklist` (from `automacoes-n8n/infra/templates`) as an activation gate.

### 6.7 Client-kit — `/atualizar-equipe` + monthly distribution

- **`/atualizar-equipe`**: reads `.equipe/identity.json` → `POST /api/atualizar` (`Bearer update_token`) → receives `{ version, workflows[], knowledge[], skills[], changelog, min_kit_version }`. If `version` already in `applied_updates` → "already up to date". Otherwise: shows `changelog` in the user's language level → for each new/changed workflow, runs the **isolated flow (§6.6)** → updates local `knowledge/` + `skills/` → writes `version` to `.equipe/version.json`. Idempotent, with backup. **Buyer's Railway token never leaves their machine.**
- **Server-side source:** `updates_registry` + versioned artifacts in `control-plane/templates-catalog/` (the `isaque-v1` already exists).

### 6.8 Client-kit — n8n-ops Infrastructure (extra services on the user's Railway)

**Runtime** capability of `/n8n-ops` (not our dev-task): when a user's automation needs infrastructure beyond n8n (e.g. their own Postgres/Redis, a worker, a database for an automation), Nova can **provision extra services on the user's own Railway**, on demand, reusing the generalized provisioning libs (`railway-provision.mjs`).

- **Railway token via `/credenciais` (§6.5)** — never persisted on our server; lives only on the user's machine (same boundary as n8n tokens). Nova asks for the Account Token when needed, uses it, and does not store it in an unsafe place.
- **Governed like everything else:** creating/changing a Railway service is 🔴 (approval) — presents the effect + estimated cost + confirms; logs what was created; never creates infrastructure "blindly".
- **Scope:** the user's day-to-day (the infrastructure their automations require). **Not** to be confused with our control-service infrastructure (that is our concern, in our Railway/database — separate scopes).

---

## 7. Security and secrets

- **Never persist** buyer's Railway / n8n API / n8n MCP token (in-flight closure only). This is already the current behavior — keep it.
- `MASTER_SECRET`, `HUBLA_WEBHOOK_TOKEN`, `LICENSE_WORKER_SECRET`, `DATABASE_URL` → Railway service env, never in git (`.env.example` with placeholders only).
- `.equipe/` and `credenciais/` gitignored in the kit.
- **Secret gate before ANY push** (project rule — has leaked twice): `git grep -lE` of sensitive patterns across the entire repo, require **0**, before any `git push`. `git push`/`gh` = sensitive operation (confirm).
- Webhook: compare `x-hubla-token` in constant time; dedup by idempotency (partial anti-replay); HTTPS.

---

## 8. Testing strategy (E2E-only is law)

- **Keep** existing tests: `test-gate.mjs` (12), `test-server.mjs` (13), `test-wire.mjs` (8), `import-template --self-test`, email-worker `test-extract.mjs` (6).
- **New (unit/integration):** hub.la webhook parser (v2 envelope, add/remove events, idempotency); `update_token` derivation (deterministic HKDF); phase machine (`markPhase` transitions); plan limit gate; `preferencias.json` gate (hook blocks when `preenchido=false`).
- **Real E2E (counts for real):** real hub.la webhook (test purchase in panel → capture `x-hubla-token`/`x-hubla-idempotency` + body); phased provision against test Railway; `/atualizar-equipe` applying a dummy update via isolated flow on a real n8n. `--dry-run`/self-report **do not** count.

---

## 9. Items to confirm E2E (do not block the plan)

1. Literal enumerated values (`status`, `type`, `paymentMethod`) and exact `type` values for the Lead/Installment/Refund groups from hub.la → capture on the 1st real webhook.
2. Confirm the hub.la webhook rule is on **v2.0.0** (there is a legacy v1 with a different shape).
3. How the buyer reaches the panel (link on the thank-you page / hub.la delivery email) — confirm the path in the operator's panel.
4. Delete the "Smoke Test" test Railway instance (pre-existing pending task).

---

## 10. Out of scope (YAGNI for now)

- hub.la read REST API (no public one exists; the model is 100% webhook).
- Polling reconciliation (database is the source of truth via events).
- Multi-instance / Cloudflare topology at scale (scaling path documented, not built now).
- In-house billing/charging (hub.la is the checkout).
- Metrics admin panel (observatory) — future phase.
