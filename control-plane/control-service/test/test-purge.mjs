// test-purge.mjs — declared PII retention: conditional purge of the owner credential, age-based
// retention of requests/credentials, IP excluded from collection, and raw email/name kept out of
// provision logs.
// Cases 1-5 hit real Postgres (pure SQL; only truly tested against the database). Without
// TEST_DATABASE_URL they SKIP, like the other integration tests in this service.
// Case 6 stubs `globalThis.fetch` (same pattern as test-license-phase) and needs no database.
// Run: node control-plane/control-service/test/test-purge.mjs
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { purgeProvisionPii, purgeOldRequests, purgeStaleCredentials } from '../lib/purge.mjs';
import { recordRequest } from '../lib/provision-requests.mjs';
import { provision } from '../../provisioner/railway-provision.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('purge');

// ---------------------------------------------------------------------------
// Cases 1-5: real database (SQL). Without TEST_DATABASE_URL → SKIP these cases.
// ---------------------------------------------------------------------------
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runMigrations(pool);
    await pool.query('TRUNCATE provisions, provision_requests CASCADE');

    // Case 1: password NULL (full swap) → clears email + legacy request_ip, scoped to the id,
    // without touching download_token.
    await pool.query(
      `INSERT INTO provisions (id, request_ip, n8n_owner_email, n8n_owner_password, download_token)
       VALUES ('purge-me', '9.9.9.9', 'real@user.com', NULL, 'tok-keep')`,
    );
    await pool.query(
      `INSERT INTO provisions (id, request_ip, n8n_owner_email, n8n_owner_password, download_token)
       VALUES ('outra', '1.1.1.1', 'outro@user.com', NULL, 'tok-outra')`,
    );
    const p1 = await purgeProvisionPii(pool, 'purge-me');
    t('case1: purgeProvisionPii returns purged:true when password is NULL', p1.purged === true);
    const row1 = (await pool.query('SELECT n8n_owner_email, request_ip, download_token FROM provisions WHERE id=$1', ['purge-me'])).rows[0];
    t('case1: n8n_owner_email cleared', row1.n8n_owner_email === null);
    t('case1: legacy request_ip cleared', row1.request_ip === null);
    t('case1: download_token intact', row1.download_token === 'tok-keep');
    const outra = (await pool.query('SELECT n8n_owner_email FROM provisions WHERE id=$1', ['outra'])).rows[0];
    t('case1: scoped to provisionId (other row untouched)', outra.n8n_owner_email === 'outro@user.com');

    // Case 2: password NOT null (show-once password) → clears nothing, purged:false.
    await pool.query(
      `INSERT INTO provisions (id, request_ip, n8n_owner_email, n8n_owner_password, download_token)
       VALUES ('keep-cred', '2.2.2.2', 'show@once.com', 'A9senhaGerada1z', 'tok2')`,
    );
    const p2 = await purgeProvisionPii(pool, 'keep-cred');
    t('case2: purgeProvisionPii returns purged:false when password is NOT NULL', p2.purged === false);
    const row2 = (await pool.query('SELECT n8n_owner_email, n8n_owner_password, request_ip FROM provisions WHERE id=$1', ['keep-cred'])).rows[0];
    t('case2: show-once credential survives (email)', row2.n8n_owner_email === 'show@once.com');
    t('case2: show-once credential survives (password)', row2.n8n_owner_password === 'A9senhaGerada1z');
    t('case2: request_ip preserved while credential is alive', row2.request_ip === '2.2.2.2');

    // Case 3: purgeOldRequests deletes by created_at and returns a count.
    await pool.query('TRUNCATE provision_requests');
    await pool.query(
      `INSERT INTO provision_requests (email, created_at) VALUES
        ('velho1@x.com', now() - interval '40 days'),
        ('velho2@x.com', now() - interval '31 days'),
        ('novo@x.com',   now() - interval '5 days')`,
    );
    const p3 = await purgeOldRequests(pool, 30);
    t('case3: purgeOldRequests returns count of deleted rows', p3.deleted === 2);
    const remaining = (await pool.query('SELECT count(*)::int n FROM provision_requests')).rows[0].n;
    t('case3: only the recent request remains', remaining === 1);

    // Case 4: purgeStaleCredentials nulls credential by updated_at age and returns a count.
    await pool.query('TRUNCATE provisions CASCADE');
    await pool.query(
      `INSERT INTO provisions (id, n8n_owner_email, n8n_owner_password, download_token, n8n_url, updated_at) VALUES
        ('stale', 'stale@x.com', 'A9velha1z', 'dtok', 'https://a.up.railway.app', now() - interval '80 hours'),
        ('fresca', 'fresca@x.com', 'A9nova1z', 'dtok2', 'https://b.up.railway.app', now() - interval '1 hour')`,
    );
    const p4 = await purgeStaleCredentials(pool, 72);
    t('case4: purgeStaleCredentials returns count', p4.purged === 1);
    const stale = (await pool.query('SELECT n8n_owner_email, n8n_owner_password, download_token, n8n_url FROM provisions WHERE id=$1', ['stale'])).rows[0];
    t('case4: stale credential cleared (email)', stale.n8n_owner_email === null);
    t('case4: stale credential cleared (password)', stale.n8n_owner_password === null);
    t('case4: download_token NEVER purged', stale.download_token === 'dtok');
    t('case4: n8n_url NEVER purged', stale.n8n_url === 'https://a.up.railway.app');
    const fresca = (await pool.query('SELECT n8n_owner_email FROM provisions WHERE id=$1', ['fresca'])).rows[0];
    t('case4: recent credential intact', fresca.n8n_owner_email === 'fresca@x.com');

    // Case 5: recordRequest stores NULL in request_ip even when an IP is provided.
    await pool.query('TRUNCATE provision_requests');
    const id5 = await recordRequest(pool, { request_ip: '8.8.8.8', email: 'a@b.com', project_name: 'X', user_agent: 'ua', gate_result: 'free_mode' });
    const rec = (await pool.query('SELECT request_ip, email FROM provision_requests WHERE id=$1', [id5])).rows[0];
    t('case5: recordRequest stores NULL in request_ip even when an IP is provided', rec.request_ip === null);
    t('case5: recordRequest still stores the rest (email)', rec.email === 'a@b.com');
  } finally {
    await pool.end();
  }
} else {
  console.log('⏭️  (purge) cases 1-5 database: SKIP (set TEST_DATABASE_URL)');
}

// ---------------------------------------------------------------------------
// Case 6: logs. With fetch stubbed (same pattern as test-license-phase), the log() output from
// provision does not contain the owner email or the raw `name` — only the slug. No database needed.
// `name` includes uppercase/spaces/accents so "only the slug" is verifiable: if the log had the
// raw name, it would show "Minha Loja Legal Ção"; the slug is "minha-loja-legal-cao".
// ---------------------------------------------------------------------------
{
  const NAME = 'Minha Loja Legal Ção';
  const SLUG = 'minha-loja-legal-cao';
  const OWNER_EMAIL = 'cliente.real@gmail.com';
  const OWNER_PW = 'Escolhida99';
  const HOST = 'minha-loja-production.up.railway.app';

  // Zero out the sleeps in provision (deploy poll, waitForN8n) — the test must not wait on real time.
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => realSetTimeout(fn, 0);

  // Fetch stub: covers Railway GraphQL + healthz + n8n REST. Returns 2xx for everything, with the
  // minimum shape each provision step reads. The identity swap responds 2xx on both halves →
  // the path that reaches `(owner: ...)` in the final log line.
  const realFetch = globalThis.fetch;
  const jsonReply = (body) => ({ ok: true, status: 200, headers: { get: () => 'n8n-auth=T1' }, json: async () => body, text: async () => '' });
  globalThis.fetch = async (target, init = {}) => {
    const u = String(target);
    // Railway GraphQL (backboard) — discriminated by query in the body.
    if (u.includes('backboard.railway.com')) {
      const q = init.body ? String(init.body) : '';
      if (q.includes('me{workspaces')) return jsonReply({ data: { me: { workspaces: [{ id: 'ws1', name: 'W' }] } } });
      if (q.includes('projectCreate')) return jsonReply({ data: { projectCreate: { id: 'proj1', primaryEnvironmentId: 'env1' } } });
      if (q.includes('template(code')) return jsonReply({ data: { template: { serializedConfig: {} } } });
      if (q.includes('templateDeployV2')) return jsonReply({ data: { templateDeployV2: { projectId: 'proj1', workflowId: 'wf1' } } });
      if (q.includes('services{edges')) return jsonReply({ data: { project: { services: { edges: [{ node: { id: 'svc-primary', name: 'primary' } }] } } } });
      if (q.includes('deployments(first')) return jsonReply({ data: { deployments: { edges: [{ node: { status: 'SUCCESS' } }] } } });
      if (q.includes('serviceDomainCreate')) return jsonReply({ data: { serviceDomainCreate: { domain: HOST } } });
      if (q.includes('variableCollectionUpsert')) return jsonReply({ data: { variableCollectionUpsert: true } });
      return jsonReply({ data: {} });
    }
    // n8n healthz (waitForN8n)
    if (u.endsWith('/healthz')) return jsonReply({});
    // n8n REST (owner setup, api-keys, mcp, license, swap /me + /me/password)
    if (u.includes('/rest/')) return jsonReply({ data: { rawApiKey: 'API-KEY', apiKey: 'MCP-TOKEN' } });
    return jsonReply({});
  };

  const logs = [];
  try {
    await provision({
      token: 'rwtok', name: NAME, smokeTested: true,
      ownerEmail: OWNER_EMAIL, ownerPassword: OWNER_PW,
      log: (m) => logs.push(String(m)),
    });
  } catch (e) {
    logs.push(`__ERRO__ ${e.message}`);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.setTimeout = realSetTimeout;
  }

  const blob = logs.join('\n');
  t('case6: slug appears in the log (legitimate diagnostic)', blob.includes(SLUG));
  t('case6: owner email NEVER appears in the log', !blob.includes(OWNER_EMAIL));
  t('case6: raw `name` NEVER appears in the log', !blob.includes(NAME));
  // sanity: provision actually ran to completion (no error), otherwise the test would be vacuous.
  t('case6: provision ran to completion (no stub error)', !blob.includes('__ERRO__'));
}

done();
