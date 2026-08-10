# Control Service — Foundation: Data + Identity + hub.la Ingestion (Plan 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the persistence layer (Postgres) + buyer identity (`provisioning_id` + `update_token` HKDF) + hub.la webhook ingestion + phase machine — all testable headless, without Railway/Next.js/UI.

**Architecture:** Pure `.mjs` and DB modules in `control-plane/control-service/`, runnable and testable with `node` directly (no build, no test framework), mirroring the already-validated style of `subscriber-gate.mjs`/`test-gate.mjs`. All DB functions receive the `pool` as their first argument (testable with any Postgres). The Next.js routes, the phased provision engine, and the panel are **subsequent plans** that consume this foundation.

**Tech Stack:** Node 20 (ESM), Postgres via `pg`, IDs via `ulid`, `node:crypto` (HKDF/timingSafeEqual), `node:assert`. No TypeScript, no jest/vitest, no build step.

## Global Constraints

- **Runtime:** Node 20+, pure ESM. Every new file is `.mjs`; the package has `"type": "module"`.
- **Dependencies:** only `pg` and `ulid`. Do not add ORM, test framework, or other libs.
- **Tests:** plan runs via `node <file>`; no jest/vitest. Use the shared harness `test/harness.mjs` (Task 1). Tests that touch the DB do a **clean SKIP** (exit 0) if `TEST_DATABASE_URL` is not set.
- **Secrets NEVER persisted:** buyer's Railway / n8n API / n8n MCP token never enters the DB, log, or disk outside the in-flight closure. (This plan does not touch provision tokens — but the rule applies.)
- **Secrets via env:** `DATABASE_URL`, `TEST_DATABASE_URL`, `MASTER_SECRET`, `HUBLA_WEBHOOK_TOKEN`. `.env.example` with placeholders only; `.env` is gitignored.
- **DB functions receive `pool` as 1st argument** (explicit injection; testable with test pool).
- **Email normalized:** always `String(x).trim().toLowerCase()` (same as `subscriber-gate.mjs`).
- **E2E validation is law for real provisioning;** for pure logic (parsing, token derivation, phases, queries) unit/integration tests count.
- **`update_token` ≠ `x-hubla-token`:** the first is derived per buyer (HKDF of `MASTER_SECRET`); the second is the hub.la entry shared secret (`HUBLA_WEBHOOK_TOKEN`). Do not confuse them.

---

## File Structure

```
control-plane/control-service/
├── package.json                 # type:module, deps pg+ulid, test scripts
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
    ├── test-identity.mjs        # pure
    ├── test-hubla-webhook.mjs   # pure
    ├── test-provision-state.mjs # pure
    ├── test-db.mjs              # integration (SKIP without TEST_DATABASE_URL)
    ├── test-buyers.mjs          # integration
    └── test-limits.mjs          # integration
```

---

## Task 1: control-service package scaffold + test harness

**Files:**
- Create: `control-plane/control-service/package.json`
- Create: `control-plane/control-service/.gitignore`
- Create: `control-plane/control-service/.env.example`
- Create: `control-plane/control-service/test/harness.mjs`
- Create: `control-plane/control-service/test/test-smoke.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `makeRunner(suite: string)` → `{ t(name, cond), done(), skip(reason) }`. `t` registers pass/fail; `done()` prints summary and `process.exit(0|1)`; `skip(reason)` prints and `process.exit(0)`.

- [ ] **Step 1: Create `package.json`**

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

- [ ] **Step 2: Create `.gitignore` and `.env.example`**

`.gitignore`:
```
node_modules/
.env
.env.*
!.env.example
```

`.env.example`:
```
# Postgres for control-service (Railway). NEVER commit the real .env.
DATABASE_URL=postgres://user:pass@host:5432/dbname
# Test Postgres (throwaway). Without this, integration tests SKIP.
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/equipe_test
# Master secret for deriving the update_token per buyer (HKDF). >= 32 random bytes.
MASTER_SECRET=replace-with-32-random-bytes-in-base64
# Shared secret that hub.la sends in the x-hubla-token header (generated when activating the integration).
HUBLA_WEBHOOK_TOKEN=paste-the-hubla-token-from-the-panel
```

- [ ] **Step 3: Create the harness `test/harness.mjs`**

```javascript
// harness.mjs — minimal runner (no framework). Mirrors the test-gate.mjs style.
export function makeRunner(suite) {
  let fails = 0;
  const t = (name, cond) => {
    const ok = !!cond;
    if (!ok) fails++;
    console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`);
  };
  const done = () => {
    console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (${suite})`);
    process.exit(fails === 0 ? 0 : 1);
  };
  const skip = (reason) => {
    console.log(`⏭️  SKIP (${suite}): ${reason}`);
    process.exit(0);
  };
  return { t, done, skip };
}
```

- [ ] **Step 4: Create the smoke test `test/test-smoke.mjs`**

```javascript
import { makeRunner } from './harness.mjs';
const { t, done } = makeRunner('smoke');
t('harness loads and t() works', true);
t('2+2=4', 2 + 2 === 4);
done();
```

- [ ] **Step 5: Install deps and run the smoke test**

Run:
```bash
cd control-plane/control-service && npm install && node test/test-smoke.mjs
```
Expected: installs `pg`+`ulid`; prints `✅ PASS` ×2 and `🎉 ALL PASSED (smoke)`; exit 0.

- [ ] **Step 6: Commit**

```bash
git add control-plane/control-service/package.json control-plane/control-service/package-lock.json control-plane/control-service/.gitignore control-plane/control-service/.env.example control-plane/control-service/test/harness.mjs control-plane/control-service/test/test-smoke.mjs
git commit -m "feat(control-service): package scaffold + test harness"
```

---

## Task 2: Database layer (migrations + db.mjs)

**Files:**
- Create: `control-plane/control-service/migrations/001_init.sql`
- Create: `control-plane/control-service/lib/db.mjs`
- Test: `control-plane/control-service/test/test-db.mjs`

**Interfaces:**
- Consumes: `pg.Pool`, `TEST_DATABASE_URL` (env).
- Produces:
  - `getPool()` → `pg.Pool` singleton (from `DATABASE_URL`).
  - `query(text, params?)` → `Promise<pg.Result>`.
  - `runMigrations(pool, migrationsDir?)` → `Promise<string[]>` (filenames applied in this call).
  - `closePool()` → `Promise<void>`.

- [ ] **Step 1: Write the failing test `test/test-db.mjs`**

```javascript
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('db');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('set TEST_DATABASE_URL to run DB tests');

const pool = new pg.Pool({ connectionString: url });
try {
  // clean up state from a previous run
  await pool.query('DROP TABLE IF EXISTS schema_migrations, buyers, provision_requests, provisions, hubla_events, updates_registry CASCADE');

  const applied = await runMigrations(pool);
  t('001_init.sql was applied', applied.includes('001_init.sql'));

  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  for (const name of ['buyers', 'provision_requests', 'provisions', 'hubla_events', 'updates_registry']) {
    t(`table ${name} exists`, names.includes(name));
  }

  const again = await runMigrations(pool);
  t('migration is idempotent (2nd run does not reapply)', again.length === 0);
} finally {
  await pool.end();
}
done();
```

- [ ] **Step 2: Run and see it fail**

Run: `cd control-plane/control-service && node test/test-db.mjs`
Expected (with `TEST_DATABASE_URL` set): FAIL — `Cannot find module '../lib/db.mjs'` (or import error). Without `TEST_DATABASE_URL`: prints `⏭️ SKIP` and exit 0 (acceptable, but configure a test Postgres to actually validate).

- [ ] **Step 3: Create the migration `migrations/001_init.sql`**

```sql
-- 001_init.sql — foundational control-service schema.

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

- [ ] **Step 4: Create `lib/db.mjs`**

```javascript
// db.mjs — pool singleton + migration runner (no ORM).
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

// Applies all .sql files not yet applied, in order, each in its own transaction.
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

- [ ] **Step 5: Run and see it pass**

Run: `cd control-plane/control-service && node test/test-db.mjs`
Expected (with `TEST_DATABASE_URL`): `✅ PASS` for migration applied, 5 tables exist, idempotency; `🎉 ALL PASSED (db)`; exit 0.

- [ ] **Step 6: Commit**

```bash
git add control-plane/control-service/migrations/001_init.sql control-plane/control-service/lib/db.mjs control-plane/control-service/test/test-db.mjs
git commit -m "feat(control-service): Postgres schema + idempotent migration runner"
```

---

## Task 3: Identity — `provisioning_id` + `update_token` (HKDF)

**Files:**
- Create: `control-plane/control-service/lib/identity.mjs`
- Test: `control-plane/control-service/test/test-identity.mjs`

**Interfaces:**
- Consumes: `node:crypto`, `ulid`.
- Produces:
  - `newProvisioningId()` → `string` (ULID, 26 chars Crockford base32).
  - `deriveUpdateToken(masterSecret: string, provisioningId: string)` → `string` (base64url, 43 chars; HKDF-SHA256, 32 bytes).
  - `verifyUpdateToken(masterSecret: string, provisioningId: string, token: string)` → `boolean` (constant-time comparison).

- [ ] **Step 1: Write the failing test `test/test-identity.mjs`**

```javascript
import { newProvisioningId, deriveUpdateToken, verifyUpdateToken } from '../lib/identity.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('identity');
const SECRET = 'master-secret-de-teste-com-tamanho-suficiente-32b';

const id1 = newProvisioningId();
const id2 = newProvisioningId();
t('provisioning_id is 26 chars (ULID)', id1.length === 26);
t('provisioning_id is unique', id1 !== id2);

const tok = deriveUpdateToken(SECRET, id1);
t('update_token is a non-empty string', typeof tok === 'string' && tok.length > 0);
t('update_token is deterministic (same id+secret)', deriveUpdateToken(SECRET, id1) === tok);
t('update_token changes with provisioning_id', deriveUpdateToken(SECRET, id2) !== tok);
t('update_token changes with master secret', deriveUpdateToken('outro-secret', id1) !== tok);
t('update_token is base64url (no +/=)', !/[+/=]/.test(tok));

t('verify accepts correct token', verifyUpdateToken(SECRET, id1, tok) === true);
t('verify rejects wrong token', verifyUpdateToken(SECRET, id1, tok + 'x') === false);
t('verify rejects wrong id', verifyUpdateToken(SECRET, id2, tok) === false);
t('verify rejects empty token', verifyUpdateToken(SECRET, id1, '') === false);
done();
```

- [ ] **Step 2: Run and see it fail**

Run: `cd control-plane/control-service && node test/test-identity.mjs`
Expected: FAIL — `Cannot find module '../lib/identity.mjs'`.

- [ ] **Step 3: Create `lib/identity.mjs`**

```javascript
// identity.mjs — buyer ID (ULID) + derived update_token (HKDF-SHA256).
// update_token is NOT stored in the DB: the server revalidates by deriving from MASTER_SECRET.
import { hkdfSync, timingSafeEqual } from 'node:crypto';
import { ulid } from 'ulid';

const INFO = 'equipe-invisivel/update/v1';

export function newProvisioningId() {
  return ulid();
}

export function deriveUpdateToken(masterSecret, provisioningId) {
  if (!masterSecret) throw new Error('masterSecret required');
  if (!provisioningId) throw new Error('provisioningId required');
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

- [ ] **Step 4: Run and see it pass**

Run: `cd control-plane/control-service && node test/test-identity.mjs`
Expected: all `✅ PASS`; `🎉 ALL PASSED (identity)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/identity.mjs control-plane/control-service/test/test-identity.mjs
git commit -m "feat(control-service): provisioning_id (ULID) + HKDF-derived update_token"
```

---

## Task 4: hub.la webhook — token verification + event parsing

**Files:**
- Create: `control-plane/control-service/lib/hubla-webhook.mjs`
- Test: `control-plane/control-service/test/test-hubla-webhook.mjs`

**Interfaces:**
- Consumes: `node:crypto`.
- Produces:
  - `ADD_EVENTS: Set<string>`, `REMOVE_EVENTS: Set<string>`.
  - `verifyHublaToken(received, expected)` → `boolean` (constant time; false if either is empty or lengths differ).
  - `parseHublaEvent(body)` → `{ type: string|null, version: string|null, action: 'add'|'remove'|'ignore', buyer: { email, nome, hubla_user_id, hubla_subscription_id } | null }`. `buyer.email` normalized (trim+lowercase). `buyer` is `null` if there is no email.

- [ ] **Step 1: Write the failing test `test/test-hubla-webhook.mjs`**

```javascript
import { verifyHublaToken, parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('hubla-webhook');

// --- verifyHublaToken ---
t('equal token → ok', verifyHublaToken('abc123', 'abc123') === true);
t('different token → fail', verifyHublaToken('abc123', 'xyz789') === false);
t('different lengths → fail', verifyHublaToken('abc', 'abcd') === false);
t('received empty → fail', verifyHublaToken('', 'abc') === false);
t('expected undefined → fail', verifyHublaToken('abc', undefined) === false);

// --- parseHublaEvent: member_added (joins) ---
const added = {
  type: 'customer.member_added',
  version: '2.0.0',
  event: {
    product: { id: 'prod_1', name: 'n8n-governance-kit' },
    subscription: { id: 'sub_9', status: 'active' },
    user: { id: 'usr_7', firstName: 'Fulano', lastName: 'Silva', email: 'Comprador@Email.com', document: '00000000000', phone: '+5511999999999' },
  },
};
const a = parseHublaEvent(added);
t('member_added → action add', a.action === 'add');
t('email normalized (lowercase/trim)', a.buyer.email === 'comprador@email.com');
t('nome joined', a.buyer.nome === 'Fulano Silva');
t('hubla_user_id extracted', a.buyer.hubla_user_id === 'usr_7');
t('hubla_subscription_id extracted', a.buyer.hubla_subscription_id === 'sub_9');
t('version preserved', a.version === '2.0.0');

// --- member_removed (leaves) ---
const removed = { type: 'customer.member_removed', version: '2.0.0', event: { subscription: { id: 'sub_9', status: 'inactive' }, user: { email: 'comprador@email.com' } } };
t('member_removed → action remove', parseHublaEvent(removed).action === 'remove');

// --- other exit events ---
t('subscription.deactivated → remove', parseHublaEvent({ type: 'subscription.deactivated', event: { user: { email: 'x@y.com' } } }).action === 'remove');
t('invoice.refunded → remove', parseHublaEvent({ type: 'invoice.refunded', event: { user: { email: 'x@y.com' } } }).action === 'remove');

// --- payment_succeeded with payer (no event.user) ---
const paid = { type: 'invoice.payment_succeeded', version: '2.0.0', event: { invoice: { subscriptionId: 'sub_3', payer: { id: 'usr_2', firstName: 'Ana', email: 'ana@loja.com' } } } };
const p = parseHublaEvent(paid);
t('payment_succeeded → action add', p.action === 'add');
t('payer used when no event.user', p.buyer.email === 'ana@loja.com');
t('invoice subscriptionId becomes hubla_subscription_id', p.buyer.hubla_subscription_id === 'sub_3');

// --- ignored event ---
const ignored = parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'x@y.com' } } });
t('unmapped event → action ignore', ignored.action === 'ignore');

// --- no email → buyer null ---
t('no email → buyer null', parseHublaEvent({ type: 'customer.member_added', event: {} }).buyer === null);
done();
```

- [ ] **Step 2: Run and see it fail**

Run: `cd control-plane/control-service && node test/test-hubla-webhook.mjs`
Expected: FAIL — `Cannot find module '../lib/hubla-webhook.mjs'`.

- [ ] **Step 3: Create `lib/hubla-webhook.mjs`**

```javascript
// hubla-webhook.mjs — x-hubla-token verification + v2 envelope parsing.
// Contract confirmed in v2 docs (hubla.gitbook.io). Events enumerated below.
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

- [ ] **Step 4: Run and see it pass**

Run: `cd control-plane/control-service && node test/test-hubla-webhook.mjs`
Expected: all `✅ PASS`; `🎉 ALL PASSED (hubla-webhook)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/hubla-webhook.mjs control-plane/control-service/test/test-hubla-webhook.mjs
git commit -m "feat(control-service): x-hubla-token verification + v2 webhook parsing"
```

---

## Task 5: Phase machine (`provision-state.mjs`)

**Files:**
- Create: `control-plane/control-service/lib/provision-state.mjs`
- Test: `control-plane/control-service/test/test-provision-state.mjs`

**Interfaces:**
- Consumes: nothing (pure).
- Produces:
  - `PHASES: string[]` = `['solicitacao','infra','dominio','setup','licenca','kit','pronto']`.
  - `newState()` → `{ state: string, current_phase: string|null, phases: Array<{name,status,started_at,ended_at,error}> }` (all phases start as `pending`).
  - `markPhase(state, name, status, error?)` → same object mutated. `status ∈ 'pending'|'running'|'done'|'error'`. On `error`, sets `state = 'error.<name>'`; otherwise uses the state map. Throws if `name` is not a known phase.

- [ ] **Step 1: Write the failing test `test/test-provision-state.mjs`**

```javascript
import { PHASES, newState, markPhase } from '../lib/provision-state.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('provision-state');

t('PHASES in expected order', PHASES.join(',') === 'solicitacao,infra,dominio,setup,licenca,kit,pronto');

const s = newState();
t('all phases start pending', s.phases.every((p) => p.status === 'pending'));
t('initial state', s.state === 'requested');
t('one phase per PHASE', s.phases.length === PHASES.length);

markPhase(s, 'infra', 'running');
const infra = s.phases.find((p) => p.name === 'infra');
t('infra running has started_at', typeof infra.started_at === 'string');
t('current_phase = infra', s.current_phase === 'infra');
t('state mapped on running', s.state === 'infra.creating');

markPhase(s, 'infra', 'done');
t('infra done has ended_at', typeof infra.ended_at === 'string');

markPhase(s, 'setup', 'error', 'owner-setup failed');
const setup = s.phases.find((p) => p.name === 'setup');
t('setup error stores message', setup.error === 'owner-setup failed');
t('state becomes error.setup', s.state === 'error.setup');

let threw = false;
try { markPhase(s, 'unknown', 'running'); } catch { threw = true; }
t('unknown phase throws', threw === true);
done();
```

- [ ] **Step 2: Run and see it fail**

Run: `cd control-plane/control-service && node test/test-provision-state.mjs`
Expected: FAIL — `Cannot find module '../lib/provision-state.mjs'`.

- [ ] **Step 3: Create `lib/provision-state.mjs`**

```javascript
// provision-state.mjs — provisioning phase machine (mirrors genio pattern).
// Persisted in provisions.phases (jsonb). NEVER store tokens here.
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
  if (!p) throw new Error(`unknown phase: ${name}`);
  p.status = status;
  const now = new Date().toISOString();
  if (status === 'running') { p.started_at = now; p.error = null; state.current_phase = name; }
  if (status === 'done' || status === 'error') p.ended_at = now;
  if (status === 'error') p.error = error ? String(error).slice(0, 500) : 'error';
  state.state = status === 'error' ? `error.${name}` : (STATE_BY_PHASE[name] || state.state);
  return state;
}
```

- [ ] **Step 4: Run and see it pass**

Run: `cd control-plane/control-service && node test/test-provision-state.mjs`
Expected: all `✅ PASS`; `🎉 ALL PASSED (provision-state)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/provision-state.mjs control-plane/control-service/test/test-provision-state.mjs
git commit -m "feat(control-service): provisioning phase machine"
```

---

## Task 6: Buyers — idempotency + upsert by event

**Files:**
- Create: `control-plane/control-service/lib/buyers.mjs`
- Test: `control-plane/control-service/test/test-buyers.mjs`

**Interfaces:**
- Consumes: `pg.Pool`; `newProvisioningId` (from `identity.mjs`); `parseHublaEvent` (from `hubla-webhook.mjs`); `runMigrations` (from `db.mjs`).
- Produces:
  - `recordHublaEvent(pool, idempotencyKey, type)` → `Promise<boolean>` (true = new/process; false = duplicate). If `idempotencyKey` is empty, returns `true` (no dedup).
  - `upsertBuyerFromEvent(pool, parsed)` → `Promise<object|null>` — `buyers` row or `null` (`ignore` action / no buyer). `add` → status `whitelisted` (creates with new `provisioning_id` if not exists; preserves existing id on conflict). `remove` → status `canceled` (or `null` if email unknown).
  - `getBuyerByEmail(pool, email)` → `Promise<object|null>`.

- [ ] **Step 1: Write the failing test `test/test-buyers.mjs`**

```javascript
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from '../lib/buyers.mjs';
import { parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('buyers');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('set TEST_DATABASE_URL to run DB tests');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, hubla_events CASCADE');

  // idempotency
  t('1st event is new', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === true);
  t('same idempotency-key is duplicate', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === false);
  t('no key → process (true)', (await recordHublaEvent(pool, '', 'x')) === true);

  // add creates whitelisted buyer with provisioning_id
  const added = parseHublaEvent({
    type: 'customer.member_added', version: '2.0.0',
    event: { subscription: { id: 'sub_1', status: 'active' }, user: { firstName: 'Ana', email: 'ANA@Loja.com', id: 'u1' } },
  });
  const b1 = await upsertBuyerFromEvent(pool, added);
  t('add creates buyer', b1 && b1.email === 'ana@loja.com');
  t('add → status whitelisted', b1.status === 'whitelisted');
  t('add generates provisioning_id', typeof b1.provisioning_id === 'string' && b1.provisioning_id.length === 26);
  t('default plan', b1.plano === 'default');

  // re-add (conflict) preserves provisioning_id
  const b1b = await upsertBuyerFromEvent(pool, added);
  t('re-add preserves provisioning_id', b1b.provisioning_id === b1.provisioning_id);

  // remove → canceled
  const removed = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'ana@loja.com' } } });
  const b2 = await upsertBuyerFromEvent(pool, removed);
  t('remove → status canceled', b2.status === 'canceled');
  t('remove preserves provisioning_id', b2.provisioning_id === b1.provisioning_id);

  // remove of unknown email → null
  const unknown = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'doesnotexist@x.com' } } });
  t('remove of unknown → null', (await upsertBuyerFromEvent(pool, unknown)) === null);

  // ignore → null
  t('action ignore → null', (await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'ana@loja.com' } } }))) === null);

  // getByEmail
  t('getBuyerByEmail finds', (await getBuyerByEmail(pool, 'ana@loja.com')).email === 'ana@loja.com');
  t('getBuyerByEmail normalizes', (await getBuyerByEmail(pool, '  ANA@LOJA.COM ')) !== null);
  t('getBuyerByEmail not found → null', (await getBuyerByEmail(pool, 'nope@x.com')) === null);
} finally {
  await pool.end();
}
done();
```

- [ ] **Step 2: Run and see it fail**

Run: `cd control-plane/control-service && node test/test-buyers.mjs`
Expected (with `TEST_DATABASE_URL`): FAIL — `Cannot find module '../lib/buyers.mjs'`.

- [ ] **Step 3: Create `lib/buyers.mjs`**

```javascript
// buyers.mjs — source of truth for buyers, fed ONLY by hub.la webhook.
import { newProvisioningId } from './identity.mjs';

const norm = (s) => String(s ?? '').trim().toLowerCase();

// true = new event (process); false = duplicate. No key → process.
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

- [ ] **Step 4: Run and see it pass**

Run: `cd control-plane/control-service && node test/test-buyers.mjs`
Expected: all `✅ PASS`; `🎉 ALL PASSED (buyers)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add control-plane/control-service/lib/buyers.mjs control-plane/control-service/test/test-buyers.mjs
git commit -m "feat(control-service): hub.la ingestion → buyers (idempotency + event-driven upsert)"
```

---

## Task 7: Requests + Plan limits

**Files:**
- Create: `control-plane/control-service/lib/provision-requests.mjs`
- Create: `control-plane/control-service/lib/limits.mjs`
- Test: `control-plane/control-service/test/test-limits.mjs`

**Interfaces:**
- Consumes: `pg.Pool`; `runMigrations`, `upsertBuyerFromEvent`, `parseHublaEvent`.
- Produces:
  - `recordRequest(pool, { request_ip, email, project_name, user_agent, gate_result })` → `Promise<number>` (row id).
  - `PLAN_LIMITS: Record<string, number|null>` = `{ default: null }` (null = unlimited).
  - `monthlyProvisionCount(pool, buyerId, now?)` → `Promise<number>` (provisions in the current month of `now`).
  - `checkProvisionLimit(pool, buyer, now?)` → `Promise<{ allowed: boolean, reason: string, count: number|null, limit: number|null }>`.

- [ ] **Step 1: Write the failing test `test/test-limits.mjs`**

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
if (!url) skip('set TEST_DATABASE_URL to run DB tests');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, provisions, provision_requests, hubla_events CASCADE');

  // recordRequest writes and returns id
  const id = await recordRequest(pool, { request_ip: '1.2.3.4', email: 'a@b.com', project_name: 'Loja X', user_agent: 'jest', gate_result: 'authorized' });
  t('recordRequest returns numeric id', Number.isInteger(id) && id > 0);
  const row = (await pool.query('SELECT * FROM provision_requests WHERE id=$1', [id])).rows[0];
  t('request_ip written', row.request_ip === '1.2.3.4');
  t('gate_result written', row.gate_result === 'authorized');

  // buyer + limits
  const buyer = await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'customer.member_added', event: { user: { email: 'lim@x.com' } } }));
  t('PLAN_LIMITS.default is unlimited (null)', PLAN_LIMITS.default === null);

  const chk0 = await checkProvisionLimit(pool, buyer);
  t('default plan → allowed (unlimited)', chk0.allowed === true && chk0.reason === 'ilimitado');

  t('initial count = 0', (await monthlyProvisionCount(pool, buyer.provisioning_id)) === 0);
  await pool.query("INSERT INTO provisions(id, buyer_id, phases, state) VALUES('p1',$1,'[]'::jsonb,'ready')", [buyer.provisioning_id]);
  t('count after 1 provision = 1', (await monthlyProvisionCount(pool, buyer.provisioning_id)) === 1);

  // plan with finite limit
  await pool.query("UPDATE buyers SET plano='lite' WHERE provisioning_id=$1", [buyer.provisioning_id]);
  PLAN_LIMITS.lite = 1; // simulates a limited plan
  const buyerLite = (await pool.query('SELECT * FROM buyers WHERE provisioning_id=$1', [buyer.provisioning_id])).rows[0];
  const chk1 = await checkProvisionLimit(pool, buyerLite);
  t('lite plan at limit → blocked', chk1.allowed === false && chk1.reason === 'limite_excedido');
  t('chk reports count and limit', chk1.count === 1 && chk1.limit === 1);
} finally {
  await pool.end();
}
done();
```

- [ ] **Step 2: Run and see it fail**

Run: `cd control-plane/control-service && node test/test-limits.mjs`
Expected (with `TEST_DATABASE_URL`): FAIL — `Cannot find module '../lib/provision-requests.mjs'`.

- [ ] **Step 3: Create `lib/provision-requests.mjs`**

```javascript
// provision-requests.mjs — records EVERY provision attempt (with IP), even gate-denied ones.
export async function recordRequest(pool, { request_ip, email, project_name, user_agent, gate_result }) {
  const r = await pool.query(
    `INSERT INTO provision_requests (request_ip, email, project_name, user_agent, gate_result)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [request_ip ?? null, email ?? null, project_name ?? null, user_agent ?? null, gate_result ?? null],
  );
  return Number(r.rows[0].id);
}
```

- [ ] **Step 4: Create `lib/limits.mjs`**

```javascript
// limits.mjs — kit provisioning limit per month, per plan. null = unlimited (default for all).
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

- [ ] **Step 5: Run and see it pass**

Run: `cd control-plane/control-service && node test/test-limits.mjs`
Expected: all `✅ PASS`; `🎉 ALL PASSED (limits)`; exit 0.

- [ ] **Step 6: Run the full suite**

Run: `cd control-plane/control-service && npm test`
Expected: all suites pass (integration does SKIP if `TEST_DATABASE_URL` is absent — set a test Postgres to validate properly).

- [ ] **Step 7: Commit**

```bash
git add control-plane/control-service/lib/provision-requests.mjs control-plane/control-service/lib/limits.mjs control-plane/control-service/test/test-limits.mjs
git commit -m "feat(control-service): request logging (with IP) + monthly limit per plan"
```

---

## Self-Review (filled)

**1. Spec coverage (Plan 1 = Phase 0 + Phase 1 ingestion):**

| Spec requirement | Task |
|---|---|
| Postgres: `buyers`, `provision_requests`, `provisions` (phases jsonb), `updates_registry`, idempotency (`hubla_events`) | Task 2 |
| `provisioning_id` (ULID) + `update_token` HKDF (DB does not store reversible secret) | Task 3 |
| hub.la webhook `x-hubla-token` + v2 parsing + `member_added/removed` + `x-hubla-idempotency` dedup | Tasks 4, 6 |
| Phase machine `['solicitacao','infra','dominio','setup','licenca','kit','pronto']` | Task 5 |
| Event-driven ingestion → buyers as source of truth | Task 6 |
| IP/request logging before provision | Task 7 |
| Monthly limit per plan (default unlimited) | Task 7 |

**Out of scope for this plan (subsequent plans, explicit):** phased provision engine (`provision-runner` + `onPhase` in `railway-provision.mjs` + identity baking in `kit-builder`); Next.js routes (`/webhook/hubla`, `/solicitar`, `/provision`, `/status`, `/atualizar`, `/download`); Next.js panel (form→stepper→download); kit governance (`preferencias.json`, `/credenciais`, `/promover`, `/integrar-api`, `/atualizar-equipe`); monthly distribution (`updates_registry` + manifest).

**2. Placeholder scan:** no TBD/TODO/"add error handling". Every step has complete code.

**3. Type consistency:** `pool` as 1st arg in all DB functions; `parseHublaEvent` returns `{type,version,action,buyer}` consumed identically in Tasks 6/7; `newProvisioningId`/`deriveUpdateToken` identical names in Task 3 and consumers; `PHASES`/`markPhase` consistent; `buyer.provisioning_id`/`buyer.plano`/`buyer.email` used consistently.

---

## Next plans (in order)

1. **Plan 2 — Phased provision engine:** additive `onPhase` in `railway-provision.mjs` + identity baking in `kit-builder.mjs` + `provision-runner.mjs` (orchestrates phases → persists in `provisions`).
2. **Plan 3 — Next.js app + routes:** Next.js scaffold in `control-service`, route handlers consuming the libs (`/api/webhook/hubla`, `/api/solicitar`, `/api/provision`, `/api/status/:id`, `/api/download/:token`), Railway deploy at `<YOUR-DOMAIN>`.
3. **Plan 4 — Panel:** Next.js UI (form → phased stepper → download `equipe_invisivel_{slug}.zip`), mockup visual.
4. **Plan 5 — Kit governance (Phase 2):** `preferencias.json` + dual gate + `/configurar` · `credenciais/` · `/promover` · `/integrar-api` · port `/n8n-backup|health|failures`.
5. **Plan 6 — Monthly update (Phase 3):** `/api/atualizar` + `updates_registry` + `/atualizar-equipe`.
6. **Plan 7 — Limits (Phase 4):** enforcement in routes + finite plans.
