# Control Service — Fundação: Dados + Identidade + Ingestão hub.la (Plano 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir a camada de persistência (Postgres) + identidade do comprador (`provisioning_id` + `update_token` HKDF) + ingestão de webhooks da hub.la + máquina de fases — toda testável headless, sem Railway/Next.js/UI.

**Architecture:** Módulos `.mjs` puros e de DB em `control-plane/control-service/`, rodáveis e testáveis com `node` direto (sem build, sem framework de teste), espelhando o estilo já validado de `subscriber-gate.mjs`/`test-gate.mjs`. Todas as funções de banco recebem o `pool` como primeiro argumento (testáveis com qualquer Postgres). As rotas Next.js, o engine de provisão faseada e o painel são **planos posteriores** que consomem esta fundação.

**Tech Stack:** Node 20 (ESM), Postgres via `pg`, IDs via `ulid`, `node:crypto` (HKDF/timingSafeEqual), `node:assert`. Sem TypeScript, sem jest/vitest, sem build step.

## Global Constraints

- **Runtime:** Node 20+, ESM puro. Todo arquivo novo é `.mjs`; o pacote tem `"type": "module"`.
- **Dependências:** apenas `pg` e `ulid`. Não adicionar ORM, framework de teste, nem outras libs.
- **Testes:** plano roda via `node <arquivo>`; sem jest/vitest. Usar o harness compartilhado `test/harness.mjs` (Task 1). Testes que tocam o banco fazem **SKIP limpo** (exit 0) se `TEST_DATABASE_URL` não estiver setado.
- **Segredos NUNCA persistidos:** token Railway / n8n API / n8n MCP do comprador jamais entram em banco, log ou disco fora da closure in-flight. (Este plano não toca em tokens de provisão — mas a regra vale.)
- **Segredos via env:** `DATABASE_URL`, `TEST_DATABASE_URL`, `MASTER_SECRET`, `HUBLA_WEBHOOK_TOKEN`. `.env.example` só com placeholders; `.env` é gitignored.
- **Funções de DB recebem `pool` como 1º argumento** (injeção explícita; testável com pool de teste).
- **Email normalizado:** sempre `String(x).trim().toLowerCase()` (igual ao `subscriber-gate.mjs`).
- **Copy em pt-BR.**
- **Validação E2E é lei para provisão real;** para lógica pura (parsing, derivação de token, fases, queries) testes unitários/integração contam.
- **`update_token` ≠ `x-hubla-token`:** o primeiro é derivado por comprador (HKDF do `MASTER_SECRET`); o segundo é o shared secret de entrada da hub.la (`HUBLA_WEBHOOK_TOKEN`). Não confundir.

---

## File Structure

```
control-plane/control-service/
├── package.json                 # type:module, deps pg+ulid, scripts de teste
├── .env.example                 # placeholders (DATABASE_URL, MASTER_SECRET, HUBLA_WEBHOOK_TOKEN)
├── .gitignore                   # .env, node_modules
├── migrations/
│   └── 001_init.sql             # buyers, provision_requests, provisions, hubla_events, updates_registry
├── lib/
│   ├── db.mjs                   # getPool, query, runMigrations, closePool
│   ├── identity.mjs             # newProvisioningId, deriveUpdateToken, verifyUpdateToken
│   ├── hubla-webhook.mjs        # verifyHublaToken, parseHublaEvent, ADD_EVENTS, REMOVE_EVENTS
│   ├── provision-state.mjs      # PHASES, newState, markPhase
│   ├── buyers.mjs               # recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail
│   ├── provision-requests.mjs   # recordRequest
│   └── limits.mjs               # PLAN_LIMITS, monthlyProvisionCount, checkProvisionLimit
└── test/
    ├── harness.mjs              # makeRunner(suite) → { t, done, skip }
    ├── test-identity.mjs        # puro
    ├── test-hubla-webhook.mjs   # puro
    ├── test-provision-state.mjs # puro
    ├── test-db.mjs              # integração (SKIP sem TEST_DATABASE_URL)
    ├── test-buyers.mjs          # integração
    └── test-limits.mjs          # integração
```

---

## Task 1: Scaffold do pacote control-service + harness de teste

**Files:**
- Create: `control-plane/control-service/package.json`
- Create: `control-plane/control-service/.gitignore`
- Create: `control-plane/control-service/.env.example`
- Create: `control-plane/control-service/test/harness.mjs`
- Create: `control-plane/control-service/test/test-smoke.mjs`

**Interfaces:**
- Consumes: nada.
- Produces: `makeRunner(suite: string)` → `{ t(name, cond), done(), skip(reason) }`. `t` registra pass/fail; `done()` imprime resumo e `process.exit(0|1)`; `skip(reason)` imprime e `process.exit(0)`.

- [ ] **Step 1: Criar o `package.json`**

```json
{
  "name": "equipe-invisivel-control-service",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Control service da Equipe Invisivel: persistencia, identidade e ingestao hub.la",
  "scripts": {
    "test": "node test/test-smoke.mjs && node test/test-identity.mjs && node test/test-hubla-webhook.mjs && node test/test-provision-state.mjs && node test/test-db.mjs && node test/test-buyers.mjs && node test/test-limits.mjs",
    "migrate": "node -e \"import('./lib/db.mjs').then(m=>m.runMigrations(m.getPool())).then(a=>console.log('aplicadas:',a)).then(()=>process.exit(0))\""
  },
  "dependencies": {
    "pg": "^8.11.5",
    "ulid": "^2.3.0"
  }
}
```

- [ ] **Step 2: Criar `.gitignore` e `.env.example`**

`.gitignore`:
```
node_modules/
.env
.env.*
!.env.example
```

`.env.example`:
```
# Postgres do control-service (Railway). NUNCA commitar o .env real.
DATABASE_URL=postgres://user:pass@host:5432/dbname
# Postgres de TESTE (throwaway). Sem isto, os testes de integracao fazem SKIP.
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/equipe_test
# Master secret para derivar o update_token por comprador (HKDF). >= 32 bytes aleatorios.
MASTER_SECRET=troque-por-32-bytes-aleatorios-em-base64
# Shared secret que a hub.la envia no header x-hubla-token (gerado ao ativar a integracao).
HUBLA_WEBHOOK_TOKEN=cole-o-hubla-token-do-painel
```

- [ ] **Step 3: Criar o harness `test/harness.mjs`**

```javascript
// harness.mjs — runner minimo (sem framework). Espelha o estilo de test-gate.mjs.
export function makeRunner(suite) {
  let fails = 0;
  const t = (name, cond) => {
    const ok = !!cond;
    if (!ok) fails++;
    console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`);
  };
  const done = () => {
    console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (${suite})`);
    process.exit(fails === 0 ? 0 : 1);
  };
  const skip = (reason) => {
    console.log(`⏭️  SKIP (${suite}): ${reason}`);
    process.exit(0);
  };
  return { t, done, skip };
}
```

- [ ] **Step 4: Criar o smoke test `test/test-smoke.mjs`**

```javascript
import { makeRunner } from './harness.mjs';
const { t, done } = makeRunner('smoke');
t('harness carrega e t() funciona', true);
t('2+2=4', 2 + 2 === 4);
done();
```

- [ ] **Step 5: Instalar deps e rodar o smoke**

Run:
```bash
cd control-plane/control-service && npm install && node test/test-smoke.mjs
```
Expected: instala `pg`+`ulid`; imprime `✅ PASS` x2 e `🎉 TODOS PASSARAM (smoke)`; exit 0.

- [ ] **Step 6: Commit**

```bash
git add control-plane/control-service/package.json control-plane/control-service/package-lock.json control-plane/control-service/.gitignore control-plane/control-service/.env.example control-plane/control-service/test/harness.mjs control-plane/control-service/test/test-smoke.mjs
git commit -m "feat(control-service): scaffold do pacote + harness de teste"
```

---

## Task 2: Camada de banco (migrations + db.mjs)

**Files:**
- Create: `control-plane/control-service/migrations/001_init.sql`
- Create: `control-plane/control-service/lib/db.mjs`
- Test: `control-plane/control-service/test/test-db.mjs`

**Interfaces:**
- Consumes: `pg.Pool`, `TEST_DATABASE_URL` (env).
- Produces:
  - `getPool()` → `pg.Pool` singleton (de `DATABASE_URL`).
  - `query(text, params?)` → `Promise<pg.Result>`.
  - `runMigrations(pool, migrationsDir?)` → `Promise<string[]>` (filenames aplicados nesta chamada).
  - `closePool()` → `Promise<void>`.

- [ ] **Step 1: Escrever o teste que falha `test/test-db.mjs`**

```javascript
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('db');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL para rodar os testes de banco');

const pool = new pg.Pool({ connectionString: url });
try {
  // limpa estado de uma run anterior
  await pool.query('DROP TABLE IF EXISTS schema_migrations, buyers, provision_requests, provisions, hubla_events, updates_registry CASCADE');

  const applied = await runMigrations(pool);
  t('001_init.sql foi aplicada', applied.includes('001_init.sql'));

  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  for (const name of ['buyers', 'provision_requests', 'provisions', 'hubla_events', 'updates_registry']) {
    t(`tabela ${name} existe`, names.includes(name));
  }

  const again = await runMigrations(pool);
  t('migration e idempotente (2a run nao reaplica)', again.length === 0);
} finally {
  await pool.end();
}
done();
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd control-plane/control-service && node test/test-db.mjs`
Expected (com `TEST_DATABASE_URL` setado): FAIL — `Cannot find module '../lib/db.mjs'` (ou erro de import). Sem `TEST_DATABASE_URL`: imprime `⏭️ SKIP` e exit 0 (aceitável, mas configure um Postgres de teste para validar de verdade).

- [ ] **Step 3: Criar a migration `migrations/001_init.sql`**

```sql
-- 001_init.sql — schema fundacional do control-service.

CREATE TABLE IF NOT EXISTS buyers (
  provisioning_id        TEXT PRIMARY KEY,
  email                  TEXT UNIQUE NOT NULL,
  nome                   TEXT,
  plano                  TEXT NOT NULL DEFAULT 'default',
  status                 TEXT NOT NULL DEFAULT 'whitelisted',
  hubla_user_id          TEXT,
  hubla_subscription_id  TEXT,
  n8n_url                TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provision_requests (
  id            BIGSERIAL PRIMARY KEY,
  request_ip    TEXT,
  email         TEXT,
  project_name  TEXT,
  user_agent    TEXT,
  gate_result   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provisions (
  id            TEXT PRIMARY KEY,
  buyer_id      TEXT REFERENCES buyers(provisioning_id),
  request_ip    TEXT,
  project_name  TEXT,
  slug          TEXT,
  n8n_url       TEXT,
  kit_version   TEXT,
  phases        JSONB NOT NULL DEFAULT '[]'::jsonb,
  state         TEXT NOT NULL DEFAULT 'requested',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provisions_buyer_month_idx ON provisions (buyer_id, created_at);

CREATE TABLE IF NOT EXISTS hubla_events (
  idempotency_key TEXT PRIMARY KEY,
  type            TEXT,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS updates_registry (
  version         TEXT PRIMARY KEY,
  artifacts       JSONB NOT NULL,
  min_kit_version TEXT,
  published_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- [ ] **Step 4: Criar `lib/db.mjs`**

```javascript
// db.mjs — pool singleton + runner de migrations (sem ORM).
import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

let _pool;
export function getPool() {
  if (!_pool) _pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  return _pool;
}
export function query(text, params) {
  return getPool().query(text, params);
}
export async function closePool() {
  if (_pool) { await _pool.end(); _pool = undefined; }
}

// Aplica todos os .sql ainda nao aplicados, em ordem, cada um numa transacao.
export async function runMigrations(pool, dir = MIGRATIONS_DIR) {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const applied = [];
  for (const f of files) {
    const seen = await pool.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [f]);
    if (seen.rowCount) continue;
    const sql = await readFile(join(dir, f), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(filename) VALUES($1)', [f]);
      await client.query('COMMIT');
      applied.push(f);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
  return applied;
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd control-plane/control-service && node test/test-db.mjs`
Expected (com `TEST_DATABASE_URL`): `✅ PASS` para migration aplicada, 5 tabelas existem, idempotência; `🎉 TODOS PASSARAM (db)`; exit 0.

- [ ] **Step 6: Commit**

```bash
git add control-plane/control-service/migrations/001_init.sql control-plane/control-service/lib/db.mjs control-plane/control-service/test/test-db.mjs
git commit -m "feat(control-service): schema Postgres + runner de migrations idempotente"
```

---

## Task 3: Identidade — `provisioning_id` + `update_token` (HKDF)

**Files:**
- Create: `control-plane/control-service/lib/identity.mjs`
- Test: `control-plane/control-service/test/test-identity.mjs`

**Interfaces:**
- Consumes: `node:crypto`, `ulid`.
- Produces:
  - `newProvisioningId()` → `string` (ULID, 26 chars Crockford base32).
  - `deriveUpdateToken(masterSecret: string, provisioningId: string)` → `string` (base64url, 43 chars; HKDF-SHA256, 32 bytes).
  - `verifyUpdateToken(masterSecret: string, provisioningId: string, token: string)` → `boolean` (comparação em tempo constante).

- [ ] **Step 1: Escrever o teste que falha `test/test-identity.mjs`**

```javascript
import { newProvisioningId, deriveUpdateToken, verifyUpdateToken } from '../lib/identity.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('identity');
const SECRET = 'master-secret-de-teste-com-tamanho-suficiente-32b';

const id1 = newProvisioningId();
const id2 = newProvisioningId();
t('provisioning_id tem 26 chars (ULID)', id1.length === 26);
t('provisioning_id e unico', id1 !== id2);

const tok = deriveUpdateToken(SECRET, id1);
t('update_token e string nao-vazia', typeof tok === 'string' && tok.length > 0);
t('update_token e deterministico (mesmo id+secret)', deriveUpdateToken(SECRET, id1) === tok);
t('update_token muda com o provisioning_id', deriveUpdateToken(SECRET, id2) !== tok);
t('update_token muda com o master secret', deriveUpdateToken('outro-secret', id1) !== tok);
t('update_token e base64url (sem +/=)', !/[+/=]/.test(tok));

t('verify aceita token correto', verifyUpdateToken(SECRET, id1, tok) === true);
t('verify rejeita token errado', verifyUpdateToken(SECRET, id1, tok + 'x') === false);
t('verify rejeita id errado', verifyUpdateToken(SECRET, id2, tok) === false);
t('verify rejeita token vazio', verifyUpdateToken(SECRET, id1, '') === false);
done();
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd control-plane/control-service && node test/test-identity.mjs`
Expected: FAIL — `Cannot find module '../lib/identity.mjs'`.

- [ ] **Step 3: Criar `lib/identity.mjs`**

```javascript
// identity.mjs — id do comprador (ULID) + update_token derivado (HKDF-SHA256).
// update_token NAO e guardado no banco: o server revalida derivando do MASTER_SECRET.
import { hkdfSync, timingSafeEqual } from 'node:crypto';
import { ulid } from 'ulid';

const INFO = 'equipe-invisivel/update/v1';

export function newProvisioningId() {
  return ulid();
}

export function deriveUpdateToken(masterSecret, provisioningId) {
  if (!masterSecret) throw new Error('masterSecret obrigatorio');
  if (!provisioningId) throw new Error('provisioningId obrigatorio');
  const ab = hkdfSync('sha256', Buffer.from(masterSecret), Buffer.from(provisioningId), Buffer.from(INFO), 32);
  return Buffer.from(ab).toString('base64url');
}

export function verifyUpdateToken(masterSecret, provisioningId, token) {
  if (!token) return false;
  let expected;
  try {
    expected = deriveUpdateToken(masterSecret, provisioningId);
  } catch {
    return false;
  }
  const a = Buffer.from(String(token));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd control-plane/control-service && node test/test-identity.mjs`
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (identity)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/identity.mjs control-plane/control-service/test/test-identity.mjs
git commit -m "feat(control-service): provisioning_id (ULID) + update_token derivado por HKDF"
```

---

## Task 4: Webhook hub.la — verificação de token + parsing de evento

**Files:**
- Create: `control-plane/control-service/lib/hubla-webhook.mjs`
- Test: `control-plane/control-service/test/test-hubla-webhook.mjs`

**Interfaces:**
- Consumes: `node:crypto`.
- Produces:
  - `ADD_EVENTS: Set<string>`, `REMOVE_EVENTS: Set<string>`.
  - `verifyHublaToken(received, expected)` → `boolean` (tempo constante; false se algum vazio ou tamanhos diferentes).
  - `parseHublaEvent(body)` → `{ type: string|null, version: string|null, action: 'add'|'remove'|'ignore', buyer: { email, nome, hubla_user_id, hubla_subscription_id } | null }`. `buyer.email` normalizado (trim+lowercase). `buyer` é `null` se não houver email.

- [ ] **Step 1: Escrever o teste que falha `test/test-hubla-webhook.mjs`**

```javascript
import { verifyHublaToken, parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('hubla-webhook');

// --- verifyHublaToken ---
t('token igual → ok', verifyHublaToken('abc123', 'abc123') === true);
t('token diferente → falha', verifyHublaToken('abc123', 'xyz789') === false);
t('tamanhos diferentes → falha', verifyHublaToken('abc', 'abcd') === false);
t('recebido vazio → falha', verifyHublaToken('', 'abc') === false);
t('esperado undefined → falha', verifyHublaToken('abc', undefined) === false);

// --- parseHublaEvent: member_added (entra) ---
const added = {
  type: 'customer.member_added',
  version: '2.0.0',
  event: {
    product: { id: 'prod_1', name: 'Equipe Invisivel' },
    subscription: { id: 'sub_9', status: 'active' },
    user: { id: 'usr_7', firstName: 'Fulano', lastName: 'Silva', email: 'Comprador@Email.com', document: '00000000000', phone: '+5511999999999' },
  },
};
const a = parseHublaEvent(added);
t('member_added → action add', a.action === 'add');
t('email normalizado (lowercase/trim)', a.buyer.email === 'comprador@email.com');
t('nome juntado', a.buyer.nome === 'Fulano Silva');
t('hubla_user_id extraido', a.buyer.hubla_user_id === 'usr_7');
t('hubla_subscription_id extraido', a.buyer.hubla_subscription_id === 'sub_9');
t('version preservada', a.version === '2.0.0');

// --- member_removed (sai) ---
const removed = { type: 'customer.member_removed', version: '2.0.0', event: { subscription: { id: 'sub_9', status: 'inactive' }, user: { email: 'comprador@email.com' } } };
t('member_removed → action remove', parseHublaEvent(removed).action === 'remove');

// --- outros eventos de saida ---
t('subscription.deactivated → remove', parseHublaEvent({ type: 'subscription.deactivated', event: { user: { email: 'x@y.com' } } }).action === 'remove');
t('invoice.refunded → remove', parseHublaEvent({ type: 'invoice.refunded', event: { user: { email: 'x@y.com' } } }).action === 'remove');

// --- payment_succeeded com payer (sem event.user) ---
const paid = { type: 'invoice.payment_succeeded', version: '2.0.0', event: { invoice: { subscriptionId: 'sub_3', payer: { id: 'usr_2', firstName: 'Ana', email: 'ana@loja.com' } } } };
const p = parseHublaEvent(paid);
t('payment_succeeded → action add', p.action === 'add');
t('payer usado quando nao ha event.user', p.buyer.email === 'ana@loja.com');
t('subscriptionId da invoice vira hubla_subscription_id', p.buyer.hubla_subscription_id === 'sub_3');

// --- evento ignorado ---
const ignored = parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'x@y.com' } } });
t('evento nao mapeado → action ignore', ignored.action === 'ignore');

// --- sem email → buyer null ---
t('sem email → buyer null', parseHublaEvent({ type: 'customer.member_added', event: {} }).buyer === null);
done();
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd control-plane/control-service && node test/test-hubla-webhook.mjs`
Expected: FAIL — `Cannot find module '../lib/hubla-webhook.mjs'`.

- [ ] **Step 3: Criar `lib/hubla-webhook.mjs`**

```javascript
// hubla-webhook.mjs — verificacao do x-hubla-token + parsing do envelope v2.
// Contrato confirmado nas docs v2 (hubla.gitbook.io). Eventos enumerados abaixo.
import { timingSafeEqual } from 'node:crypto';

export const ADD_EVENTS = new Set(['customer.member_added', 'invoice.payment_succeeded']);
export const REMOVE_EVENTS = new Set([
  'customer.member_removed',
  'subscription.deactivated',
  'invoice.refunded',
  'invoice.payment_failed',
]);

export function verifyHublaToken(received, expected) {
  if (!received || !expected) return false;
  const a = Buffer.from(String(received));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function parseHublaEvent(body) {
  const type = body?.type ?? null;
  const version = body?.version ?? null;
  const ev = body?.event ?? {};
  const user = ev.user || ev.invoice?.payer || {};
  const sub = ev.subscription || {};

  const email = user.email ? norm(user.email) : null;
  const buyer = email
    ? {
        email,
        nome: [user.firstName, user.lastName].filter(Boolean).join(' ') || null,
        hubla_user_id: user.id || null,
        hubla_subscription_id: sub.id || ev.invoice?.subscriptionId || null,
      }
    : null;

  const action = ADD_EVENTS.has(type) ? 'add' : REMOVE_EVENTS.has(type) ? 'remove' : 'ignore';
  return { type, version, action, buyer };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd control-plane/control-service && node test/test-hubla-webhook.mjs`
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (hubla-webhook)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/hubla-webhook.mjs control-plane/control-service/test/test-hubla-webhook.mjs
git commit -m "feat(control-service): verificacao x-hubla-token + parsing do webhook v2"
```

---

## Task 5: Máquina de fases (`provision-state.mjs`)

**Files:**
- Create: `control-plane/control-service/lib/provision-state.mjs`
- Test: `control-plane/control-service/test/test-provision-state.mjs`

**Interfaces:**
- Consumes: nada (puro).
- Produces:
  - `PHASES: string[]` = `['solicitacao','infra','dominio','setup','licenca','kit','pronto']`.
  - `newState()` → `{ state: string, current_phase: string|null, phases: Array<{name,status,started_at,ended_at,error}> }` (todas as fases começam `pending`).
  - `markPhase(state, name, status, error?)` → mesmo objeto mutado. `status ∈ 'pending'|'running'|'done'|'error'`. Em `error`, grava `state = 'error.<name>'`; senão usa o mapa de estados. Lança se `name` não é uma fase conhecida.

- [ ] **Step 1: Escrever o teste que falha `test/test-provision-state.mjs`**

```javascript
import { PHASES, newState, markPhase } from '../lib/provision-state.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('provision-state');

t('PHASES na ordem esperada', PHASES.join(',') === 'solicitacao,infra,dominio,setup,licenca,kit,pronto');

const s = newState();
t('todas as fases comecam pending', s.phases.every((p) => p.status === 'pending'));
t('state inicial', s.state === 'requested');
t('uma fase por PHASE', s.phases.length === PHASES.length);

markPhase(s, 'infra', 'running');
const infra = s.phases.find((p) => p.name === 'infra');
t('infra running tem started_at', typeof infra.started_at === 'string');
t('current_phase = infra', s.current_phase === 'infra');
t('state mapeado em running', s.state === 'infra.creating');

markPhase(s, 'infra', 'done');
t('infra done tem ended_at', typeof infra.ended_at === 'string');

markPhase(s, 'setup', 'error', 'owner-setup falhou');
const setup = s.phases.find((p) => p.name === 'setup');
t('setup error guarda mensagem', setup.error === 'owner-setup falhou');
t('state vira error.setup', s.state === 'error.setup');

let threw = false;
try { markPhase(s, 'inexistente', 'running'); } catch { threw = true; }
t('fase desconhecida lanca', threw === true);
done();
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd control-plane/control-service && node test/test-provision-state.mjs`
Expected: FAIL — `Cannot find module '../lib/provision-state.mjs'`.

- [ ] **Step 3: Criar `lib/provision-state.mjs`**

```javascript
// provision-state.mjs — maquina de fases do provisionamento (espelha o padrao do genio).
// Persistida em provisions.phases (jsonb). NUNCA guardar token aqui.
export const PHASES = ['solicitacao', 'infra', 'dominio', 'setup', 'licenca', 'kit', 'pronto'];

const STATE_BY_PHASE = {
  solicitacao: 'requested',
  infra: 'infra.creating',
  dominio: 'infra.domain',
  setup: 'infra.setup',
  licenca: 'infra.license',
  kit: 'kit.building',
  pronto: 'ready',
};

export function newState() {
  return {
    state: 'requested',
    current_phase: null,
    phases: PHASES.map((name) => ({ name, status: 'pending', started_at: null, ended_at: null, error: null })),
  };
}

export function markPhase(state, name, status, error = null) {
  const p = state.phases.find((x) => x.name === name);
  if (!p) throw new Error(`fase desconhecida: ${name}`);
  p.status = status;
  const now = new Date().toISOString();
  if (status === 'running') { p.started_at = now; p.error = null; state.current_phase = name; }
  if (status === 'done' || status === 'error') p.ended_at = now;
  if (status === 'error') p.error = error ? String(error).slice(0, 500) : 'erro';
  state.state = status === 'error' ? `error.${name}` : (STATE_BY_PHASE[name] || state.state);
  return state;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd control-plane/control-service && node test/test-provision-state.mjs`
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (provision-state)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/provision-state.mjs control-plane/control-service/test/test-provision-state.mjs
git commit -m "feat(control-service): maquina de fases do provisionamento"
```

---

## Task 6: Buyers — idempotência + upsert por evento

**Files:**
- Create: `control-plane/control-service/lib/buyers.mjs`
- Test: `control-plane/control-service/test/test-buyers.mjs`

**Interfaces:**
- Consumes: `pg.Pool`; `newProvisioningId` (de `identity.mjs`); `parseHublaEvent` (de `hubla-webhook.mjs`); `runMigrations` (de `db.mjs`).
- Produces:
  - `recordHublaEvent(pool, idempotencyKey, type)` → `Promise<boolean>` (true = novo/processar; false = duplicado). Se `idempotencyKey` for vazio, retorna `true` (sem dedupe).
  - `upsertBuyerFromEvent(pool, parsed)` → `Promise<object|null>` — linha de `buyers` ou `null` (action `ignore` / sem buyer). `add` → status `whitelisted` (cria com novo `provisioning_id` se não existe; preserva o id existente em conflito). `remove` → status `canceled` (ou `null` se email desconhecido).
  - `getBuyerByEmail(pool, email)` → `Promise<object|null>`.

- [ ] **Step 1: Escrever o teste que falha `test/test-buyers.mjs`**

```javascript
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from '../lib/buyers.mjs';
import { parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('buyers');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL para rodar os testes de banco');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, hubla_events CASCADE');

  // idempotencia
  t('1o evento e novo', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === true);
  t('mesmo idempotency-key e duplicado', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === false);
  t('sem key → processa (true)', (await recordHublaEvent(pool, '', 'x')) === true);

  // add cria buyer whitelisted com provisioning_id
  const added = parseHublaEvent({
    type: 'customer.member_added', version: '2.0.0',
    event: { subscription: { id: 'sub_1', status: 'active' }, user: { firstName: 'Ana', email: 'ANA@Loja.com', id: 'u1' } },
  });
  const b1 = await upsertBuyerFromEvent(pool, added);
  t('add cria buyer', b1 && b1.email === 'ana@loja.com');
  t('add → status whitelisted', b1.status === 'whitelisted');
  t('add gera provisioning_id', typeof b1.provisioning_id === 'string' && b1.provisioning_id.length === 26);
  t('plano default', b1.plano === 'default');

  // re-add (conflito) preserva provisioning_id
  const b1b = await upsertBuyerFromEvent(pool, added);
  t('re-add preserva provisioning_id', b1b.provisioning_id === b1.provisioning_id);

  // remove → canceled
  const removed = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'ana@loja.com' } } });
  const b2 = await upsertBuyerFromEvent(pool, removed);
  t('remove → status canceled', b2.status === 'canceled');
  t('remove preserva provisioning_id', b2.provisioning_id === b1.provisioning_id);

  // remove de email desconhecido → null
  const unknown = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'naoexiste@x.com' } } });
  t('remove de desconhecido → null', (await upsertBuyerFromEvent(pool, unknown)) === null);

  // ignore → null
  t('action ignore → null', (await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'ana@loja.com' } } }))) === null);

  // getByEmail
  t('getBuyerByEmail acha', (await getBuyerByEmail(pool, 'ana@loja.com')).email === 'ana@loja.com');
  t('getBuyerByEmail normaliza', (await getBuyerByEmail(pool, '  ANA@LOJA.COM ')) !== null);
  t('getBuyerByEmail inexistente → null', (await getBuyerByEmail(pool, 'nope@x.com')) === null);
} finally {
  await pool.end();
}
done();
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd control-plane/control-service && node test/test-buyers.mjs`
Expected (com `TEST_DATABASE_URL`): FAIL — `Cannot find module '../lib/buyers.mjs'`.

- [ ] **Step 3: Criar `lib/buyers.mjs`**

```javascript
// buyers.mjs — fonte de verdade dos compradores, alimentada SO por webhook hub.la.
import { newProvisioningId } from './identity.mjs';

const norm = (s) => String(s ?? '').trim().toLowerCase();

// true = evento novo (processar); false = duplicado. Sem key → processa.
export async function recordHublaEvent(pool, idempotencyKey, type) {
  if (!idempotencyKey) return true;
  const r = await pool.query(
    'INSERT INTO hubla_events(idempotency_key, type) VALUES($1,$2) ON CONFLICT (idempotency_key) DO NOTHING RETURNING idempotency_key',
    [idempotencyKey, type ?? null],
  );
  return r.rowCount > 0;
}

export async function upsertBuyerFromEvent(pool, parsed) {
  if (!parsed || parsed.action === 'ignore' || !parsed.buyer) return null;
  const b = parsed.buyer;

  if (parsed.action === 'add') {
    const r = await pool.query(
      `INSERT INTO buyers (provisioning_id, email, nome, hubla_user_id, hubla_subscription_id, status)
       VALUES ($1,$2,$3,$4,$5,'whitelisted')
       ON CONFLICT (email) DO UPDATE SET
         status='whitelisted',
         nome=COALESCE(EXCLUDED.nome, buyers.nome),
         hubla_user_id=COALESCE(EXCLUDED.hubla_user_id, buyers.hubla_user_id),
         hubla_subscription_id=COALESCE(EXCLUDED.hubla_subscription_id, buyers.hubla_subscription_id),
         updated_at=now()
       RETURNING *`,
      [newProvisioningId(), b.email, b.nome, b.hubla_user_id, b.hubla_subscription_id],
    );
    return r.rows[0];
  }

  // remove
  const r = await pool.query(
    `UPDATE buyers SET status='canceled', updated_at=now() WHERE email=$1 RETURNING *`,
    [b.email],
  );
  return r.rows[0] || null;
}

export async function getBuyerByEmail(pool, email) {
  const r = await pool.query('SELECT * FROM buyers WHERE email=$1', [norm(email)]);
  return r.rows[0] || null;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd control-plane/control-service && node test/test-buyers.mjs`
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (buyers)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/buyers.mjs control-plane/control-service/test/test-buyers.mjs
git commit -m "feat(control-service): ingestao hub.la → buyers (idempotencia + upsert por evento)"
```

---

## Task 7: Solicitações + Limites por plano

**Files:**
- Create: `control-plane/control-service/lib/provision-requests.mjs`
- Create: `control-plane/control-service/lib/limits.mjs`
- Test: `control-plane/control-service/test/test-limits.mjs`

**Interfaces:**
- Consumes: `pg.Pool`; `runMigrations`, `upsertBuyerFromEvent`, `parseHublaEvent`.
- Produces:
  - `recordRequest(pool, { request_ip, email, project_name, user_agent, gate_result })` → `Promise<number>` (id da linha).
  - `PLAN_LIMITS: Record<string, number|null>` = `{ default: null }` (null = ilimitado).
  - `monthlyProvisionCount(pool, buyerId, now?)` → `Promise<number>` (provisões do mês corrente de `now`).
  - `checkProvisionLimit(pool, buyer, now?)` → `Promise<{ allowed: boolean, reason: string, count: number|null, limit: number|null }>`.

- [ ] **Step 1: Escrever o teste que falha `test/test-limits.mjs`**

```javascript
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { recordRequest } from '../lib/provision-requests.mjs';
import { PLAN_LIMITS, monthlyProvisionCount, checkProvisionLimit } from '../lib/limits.mjs';
import { upsertBuyerFromEvent } from '../lib/buyers.mjs';
import { parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('limits');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL para rodar os testes de banco');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, provisions, provision_requests, hubla_events CASCADE');

  // recordRequest grava e devolve id
  const id = await recordRequest(pool, { request_ip: '1.2.3.4', email: 'a@b.com', project_name: 'Loja X', user_agent: 'jest', gate_result: 'authorized' });
  t('recordRequest devolve id numerico', Number.isInteger(id) && id > 0);
  const row = (await pool.query('SELECT * FROM provision_requests WHERE id=$1', [id])).rows[0];
  t('request_ip gravado', row.request_ip === '1.2.3.4');
  t('gate_result gravado', row.gate_result === 'authorized');

  // buyer + limites
  const buyer = await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'customer.member_added', event: { user: { email: 'lim@x.com' } } }));
  t('PLAN_LIMITS.default e ilimitado (null)', PLAN_LIMITS.default === null);

  const chk0 = await checkProvisionLimit(pool, buyer);
  t('plano default → allowed (ilimitado)', chk0.allowed === true && chk0.reason === 'ilimitado');

  t('contagem inicial = 0', (await monthlyProvisionCount(pool, buyer.provisioning_id)) === 0);
  await pool.query("INSERT INTO provisions(id, buyer_id, phases, state) VALUES('p1',$1,'[]'::jsonb,'ready')", [buyer.provisioning_id]);
  t('contagem apos 1 provisao = 1', (await monthlyProvisionCount(pool, buyer.provisioning_id)) === 1);

  // plano com limite finito
  await pool.query("UPDATE buyers SET plano='lite' WHERE provisioning_id=$1", [buyer.provisioning_id]);
  PLAN_LIMITS.lite = 1; // simula um plano limitado
  const buyerLite = (await pool.query('SELECT * FROM buyers WHERE provisioning_id=$1', [buyer.provisioning_id])).rows[0];
  const chk1 = await checkProvisionLimit(pool, buyerLite);
  t('plano lite no limite → bloqueado', chk1.allowed === false && chk1.reason === 'limite_excedido');
  t('chk reporta count e limit', chk1.count === 1 && chk1.limit === 1);
} finally {
  await pool.end();
}
done();
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd control-plane/control-service && node test/test-limits.mjs`
Expected (com `TEST_DATABASE_URL`): FAIL — `Cannot find module '../lib/provision-requests.mjs'`.

- [ ] **Step 3: Criar `lib/provision-requests.mjs`**

```javascript
// provision-requests.mjs — registra TODA tentativa de provisao (com IP), mesmo gate negado.
export async function recordRequest(pool, { request_ip, email, project_name, user_agent, gate_result }) {
  const r = await pool.query(
    `INSERT INTO provision_requests (request_ip, email, project_name, user_agent, gate_result)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [request_ip ?? null, email ?? null, project_name ?? null, user_agent ?? null, gate_result ?? null],
  );
  return Number(r.rows[0].id);
}
```

- [ ] **Step 4: Criar `lib/limits.mjs`**

```javascript
// limits.mjs — limite de provisionamento de kit por mes, por plano. null = ilimitado (default de todos).
export const PLAN_LIMITS = { default: null };

export async function monthlyProvisionCount(pool, buyerId, now = new Date()) {
  const r = await pool.query(
    `SELECT count(*)::int AS n FROM provisions
     WHERE buyer_id=$1 AND created_at >= date_trunc('month', $2::timestamptz)`,
    [buyerId, now.toISOString()],
  );
  return r.rows[0].n;
}

export async function checkProvisionLimit(pool, buyer, now = new Date()) {
  const limit = Object.prototype.hasOwnProperty.call(PLAN_LIMITS, buyer.plano)
    ? PLAN_LIMITS[buyer.plano]
    : PLAN_LIMITS.default;
  if (limit == null) return { allowed: true, reason: 'ilimitado', count: null, limit: null };
  const count = await monthlyProvisionCount(pool, buyer.provisioning_id, now);
  return count >= limit
    ? { allowed: false, reason: 'limite_excedido', count, limit }
    : { allowed: true, reason: 'ok', count, limit };
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd control-plane/control-service && node test/test-limits.mjs`
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (limits)`; exit 0.

- [ ] **Step 6: Rodar a suíte inteira**

Run: `cd control-plane/control-service && npm test`
Expected: todas as suítes passam (integração faz SKIP se `TEST_DATABASE_URL` ausente — para validar de verdade, setar um Postgres de teste).

- [ ] **Step 7: Commit**

```bash
git add control-plane/control-service/lib/provision-requests.mjs control-plane/control-service/lib/limits.mjs control-plane/control-service/test/test-limits.mjs
git commit -m "feat(control-service): registro de solicitacoes (IP) + limite mensal por plano"
```

---

## Self-Review (preenchido)

**1. Cobertura do spec (Plano 1 = Fase 0 + ingestão da Fase 1):**

| Requisito do spec | Task |
|---|---|
| Postgres: `buyers`, `provision_requests`, `provisions` (phases jsonb), `updates_registry`, idempotência (`hubla_events`) | Task 2 |
| `provisioning_id` (ULID) + `update_token` HKDF (banco não guarda segredo reversível) | Task 3 |
| Webhook hub.la `x-hubla-token` + parsing v2 + `member_added/removed` + dedupe `x-hubla-idempotency` | Tasks 4, 6 |
| Máquina de fases `['solicitacao','infra','dominio','setup','licenca','kit','pronto']` | Task 5 |
| Ingestão event-driven → buyers como fonte de verdade | Task 6 |
| Registro de IP/solicitação antes do provision | Task 7 |
| Limite mensal por plano (default ilimitado) | Task 7 |

**Fora deste plano (planos seguintes, explícito):** engine de provisão faseada (`provision-runner` + `onPhase` em `railway-provision.mjs` + identity baking no `kit-builder`); rotas Next.js (`/webhook/hubla`, `/solicitar`, `/provision`, `/status`, `/atualizar`, `/download`); painel Next.js (form→stepper→download); governança do kit (`preferencias.json`, `/credenciais`, `/promover`, `/integrar-api`, `/atualizar-equipe`); distribuição mensal (`updates_registry` + manifesto).

**2. Placeholder scan:** sem TBD/TODO/"add error handling". Todo passo tem código completo.

**3. Consistência de tipos:** `pool` 1º arg em todas as funções de DB; `parseHublaEvent` retorna `{type,version,action,buyer}` consumido igual em Tasks 6/7; `newProvisioningId`/`deriveUpdateToken` nomes idênticos em Task 3 e consumidores; `PHASES`/`markPhase` consistentes; `buyer.provisioning_id`/`buyer.plano`/`buyer.email` usados de forma consistente.

---

## Próximos planos (ordem)

1. **Plano 2 — Engine de provisão faseada:** `onPhase` aditivo em `railway-provision.mjs` + identity baking em `kit-builder.mjs` + `provision-runner.mjs` (orquestra fases → persiste em `provisions`).
2. **Plano 3 — App Next.js + rotas:** scaffold Next.js no `control-service`, route handlers consumindo as libs (`/api/webhook/hubla`, `/api/solicitar`, `/api/provision`, `/api/status/:id`, `/api/download/:token`), deploy Railway em `<control>.<SEU-DOMINIO>`.
3. **Plano 4 — Painel:** UI Next.js (form → stepper faseado → download `equipe_invisivel_{slug}.zip`), visual do mockup.
4. **Plano 5 — Governança do kit (Fase 2):** `preferencias.json` + gate duplo + `/configurar` · `credenciais/` · `/promover` · `/integrar-api` · portar `/n8n-backup|health|failures`.
5. **Plano 6 — Update mensal (Fase 3):** `/api/atualizar` + `updates_registry` + `/atualizar-equipe`.
6. **Plano 7 — Limites (Fase 4):** enforcement nas rotas + planos finitos.
