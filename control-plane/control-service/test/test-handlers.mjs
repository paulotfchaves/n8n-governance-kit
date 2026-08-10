import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { handleHublaWebhook, handleSolicitar, handleStatus, handleAtualizar, handleProvisionStart } from '../lib/handlers.mjs';
import { deriveUpdateToken } from '../lib/identity.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('handlers');
const SECRET = 'master-secret-de-teste-32-bytes-aqui-ok';

// This file validates the PAID gate (buyer in `buyers`). Free mode (default) has its own suite
// in test-free-mode.mjs; here we force REQUIRE_PURCHASE=1 to exercise the permanent gate.
// Scoped to this file: we save the original value and restore it at the end (see before `done()`),
// so any free-mode assert added to this file later will not silently inherit paid mode.
const ORIGINAL_REQUIRE_PURCHASE = process.env.REQUIRE_PURCHASE;
process.env.REQUIRE_PURCHASE = '1';

// --- PURE (no database): auth/validation branches, the security-critical ones ---
let r = await handleHublaWebhook(null, { token: 'errado', expectedToken: 'certo', body: {} });
t('hubla wrong token → 401 (before touching the database)', r.status === 401);

r = await handleSolicitar(null, { email: 'sem-arroba' });
t('solicitar invalid email → 400', r.status === 400 && r.body.reason === 'email_invalido');

r = await handleAtualizar(null, { provisioningId: 'P1', updateToken: 'errado', masterSecret: SECRET });
t('atualizar wrong update_token → 401', r.status === 401);

// --- handleProvisionStart: pure gate (injected stubs, no database) ---
const WL = { provisioning_id: 'B1', email: 'a@b.com', status: 'whitelisted', plano: 'default' };
const okDeps = (started = []) => ({ getBuyer: async () => WL, checkLimit: async () => ({ allowed: true }), startBackground: (a) => { started.push(a); return 'PROVX'; } });

r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja', railway_token: 'rw' }, okDeps());
t('provision ok → 202 + provision_id', r.status === 202 && r.body.provision_id === 'PROVX');
r = await handleProvisionStart(null, { email: 'a@b.com', railway_token: 'rw' }, okDeps());
t('provision without name → 400', r.status === 400);
r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja' }, okDeps());
t('provision without railway_token → 400', r.status === 400);
r = await handleProvisionStart(null, { email: 'sem-arroba', name: 'Loja', railway_token: 'rw' }, okDeps());
t('provision invalid email → 400 email_invalido', r.status === 400 && r.body.error === 'email_invalido');
r = await handleProvisionStart(null, { email: 'x@y.com', name: 'Loja', railway_token: 'rw' }, { getBuyer: async () => null, checkLimit: async () => ({ allowed: true }), startBackground: () => 'X' });
t('provision non-subscriber → 403', r.status === 403 && r.body.reason === 'nao_assinante');
r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja', railway_token: 'rw' }, { getBuyer: async () => ({ ...WL, status: 'canceled' }), checkLimit: async () => ({ allowed: true }), startBackground: () => 'X' });
t('provision canceled subscription → 403 nao_elegivel', r.status === 403 && r.body.reason === 'nao_elegivel_canceled');
r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja', railway_token: 'rw' }, { getBuyer: async () => WL, checkLimit: async () => ({ allowed: false, count: 3, limit: 3 }), startBackground: () => 'X' });
t('provision limit exceeded → 429', r.status === 429 && r.body.limit === 3);
const started = [];
await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja X', railway_token: 'rwtok', workspace_id: 'ws1' }, okDeps(started));
t('startBackground receives buyer+projectName+railwayToken+workspace', started[0].buyer === WL && started[0].projectName === 'Loja X' && started[0].railwayToken === 'rwtok' && started[0].workspaceId === 'ws1');
t('Railway token does not appear in the response', !JSON.stringify(r.body).includes('rwtok'));

// --- handleStatus: atomic credential claim (fake pool, discriminated by SQL) ---
{
  // Credential state outside the "public" row: the general SELECT does NOT select those columns
  // (handlers.mjs), so the mock cannot return them — if it did, a regression that served the
  // password via the general query would pass all assertions.
  let cred = { email: 'a@b.c', password: 'A9segredo1z' };
  const publicRow = {
    id: 'p1', state: 'ready', phases: [], n8n_url: 'https://x.up.railway.app', download_token: 'tok',
  };
  const seen = [];
  // Normalize whitespace and `=` spacing before discriminating: the distinction is semantic
  // (the statement that nulls the credential columns), not a literal SQL fragment.
  const isClaim = (sql) => {
    const s = String(sql).replace(/\s+/g, ' ').replace(/\s*=\s*/g, '=').trim();
    return /^UPDATE\b/i.test(s) && /n8n_owner_email=NULL/i.test(s) && /n8n_owner_password=NULL/i.test(s);
  };
  const pool = {
    // Discriminates the two queries by SQL, not by call order. The claim only returns a row while
    // the credential is still present — afterwards simulates 0 rows, as `AND p.n8n_owner_email IS NOT NULL`
    // would in real Postgres.
    query: async (sql) => {
      seen.push(String(sql));
      if (isClaim(sql)) {
        if (!cred) return { rowCount: 0, rows: [] };
        const claimed = cred;
        cred = null;
        return { rowCount: 1, rows: [claimed] };
      }
      return { rowCount: 1, rows: [publicRow] };
    },
  };

  const first = await handleStatus(pool, 'p1');
  t('1st read returns the password', first.body.n8n_owner?.password === 'A9segredo1z');
  t('1st read returns the owner email', first.body.n8n_owner?.email === 'a@b.c');
  t('general query does not mention the credential columns', !/n8n_owner_(email|password)/i.test(seen[0]));

  const second = await handleStatus(pool, 'p1');
  t('2nd read returns n8n_owner null', second.body.n8n_owner === null);
  t('2nd read still returns the rest', second.body.n8n_url === 'https://x.up.railway.app'
    && second.body.state === 'ready' && Array.isArray(second.body.phases) && second.body.download_url === '/api/download/tok');
}

// --- INTEGRATION (requires Postgres) ---
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runMigrations(pool);
    await pool.query('TRUNCATE buyers, provision_requests, provisions, hubla_events, updates_registry CASCADE');

    const added = { type: 'customer.member_added', version: '2.0.0', event: { user: { email: 'ana@loja.com', firstName: 'Ana' } } };
    let h = await handleHublaWebhook(pool, { token: 'certo', expectedToken: 'certo', idempotencyKey: 'k1', body: added });
    t('webhook add → 200 + whitelisted', h.status === 200 && h.body.status === 'whitelisted');
    h = await handleHublaWebhook(pool, { token: 'certo', expectedToken: 'certo', idempotencyKey: 'k1', body: added });
    t('webhook duplicate → dedup', h.body.dedup === true);

    let s = await handleSolicitar(pool, { request_ip: '1.2.3.4', email: 'ana@loja.com', project_name: 'X' });
    t('solicitar subscriber → authorized + provisioning_id', s.status === 200 && s.body.authorized && typeof s.body.provisioning_id === 'string');
    const provId = s.body.provisioning_id;
    s = await handleSolicitar(pool, { email: 'intruso@x.com' });
    t('solicitar non-subscriber → 403 nao_assinante', s.status === 403 && s.body.reason === 'nao_assinante');
    const reqs = await pool.query('SELECT count(*)::int n FROM provision_requests');
    t('solicitar records attempts (IP)', reqs.rows[0].n === 2);

    let st = await handleStatus(pool, 'nao-existe');
    t('status not found → 404', st.status === 404);
    await pool.query(`INSERT INTO provisions(id, buyer_id, phases, state, n8n_url)
      VALUES('prov1',$1,'[{"name":"infra","status":"done"}]'::jsonb,'ready','https://x.up.railway.app')`, [provId]);
    st = await handleStatus(pool, 'prov1');
    t('status found → 200 + state ready + phases', st.status === 200 && st.body.state === 'ready' && Array.isArray(st.body.phases));

    const tok = deriveUpdateToken(SECRET, provId);
    let a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET });
    t('atualizar without registry → atualizado:true', a.status === 200 && a.body.atualizado === true);
    await pool.query(`INSERT INTO updates_registry(version, artifacts) VALUES('2026-07', '{"workflows":[]}'::jsonb)`);
    a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET });
    t('atualizar with registry → manifest 2026-07', a.status === 200 && a.body.version === '2026-07');
    a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET, currentVersion: '2026-07' });
    t('atualizar already at version → 200 atualizado:true (no 304/body)', a.status === 200 && a.body.atualizado === true);
    await pool.query('UPDATE buyers SET status=$1 WHERE provisioning_id=$2', ['canceled', provId]);
    a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET });
    t('atualizar canceled subscription → 403', a.status === 403);
  } finally {
    await pool.end();
  }
} else {
  console.log('⏭️  (handlers) integration tests with database: SKIP (set TEST_DATABASE_URL)');
}

// Restore the original value — without this, any free-mode assert added after this point
// (in this file or another running in the same process) would silently run in paid mode.
if (ORIGINAL_REQUIRE_PURCHASE === undefined) delete process.env.REQUIRE_PURCHASE;
else process.env.REQUIRE_PURCHASE = ORIGINAL_REQUIRE_PURCHASE;

done();
