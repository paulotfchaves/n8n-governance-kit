import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { handleHublaWebhook, handleSolicitar, handleStatus, handleAtualizar } from '../lib/handlers.mjs';
import { deriveUpdateToken } from '../lib/identity.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('handlers');
const SECRET = 'master-secret-de-teste-32-bytes-aqui-ok';

// --- PURO (sem banco): branches de auth/validacao, os criticos de seguranca ---
let r = await handleHublaWebhook(null, { token: 'errado', expectedToken: 'certo', body: {} });
t('hubla token errado → 401 (antes de tocar o banco)', r.status === 401);

r = await handleSolicitar(null, { email: 'sem-arroba' });
t('solicitar email invalido → 400', r.status === 400 && r.body.reason === 'email_invalido');

r = await handleAtualizar(null, { provisioningId: 'P1', updateToken: 'errado', masterSecret: SECRET });
t('atualizar update_token errado → 401', r.status === 401);

// --- INTEGRACAO (precisa de Postgres) ---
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
    t('webhook duplicado → dedup', h.body.dedup === true);

    let s = await handleSolicitar(pool, { request_ip: '1.2.3.4', email: 'ana@loja.com', project_name: 'X' });
    t('solicitar assinante → authorized + provisioning_id', s.status === 200 && s.body.authorized && typeof s.body.provisioning_id === 'string');
    const provId = s.body.provisioning_id;
    s = await handleSolicitar(pool, { email: 'intruso@x.com' });
    t('solicitar nao-assinante → 403 nao_assinante', s.status === 403 && s.body.reason === 'nao_assinante');
    const reqs = await pool.query('SELECT count(*)::int n FROM provision_requests');
    t('solicitar registra tentativas (IP)', reqs.rows[0].n === 2);

    let st = await handleStatus(pool, 'nao-existe');
    t('status inexistente → 404', st.status === 404);
    await pool.query(`INSERT INTO provisions(id, buyer_id, phases, state, n8n_url)
      VALUES('prov1',$1,'[{"name":"infra","status":"done"}]'::jsonb,'ready','https://x.up.railway.app')`, [provId]);
    st = await handleStatus(pool, 'prov1');
    t('status existente → 200 + state ready + phases', st.status === 200 && st.body.state === 'ready' && Array.isArray(st.body.phases));

    const tok = deriveUpdateToken(SECRET, provId);
    let a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET });
    t('atualizar sem registry → atualizado:true', a.status === 200 && a.body.atualizado === true);
    await pool.query(`INSERT INTO updates_registry(version, artifacts) VALUES('2026-07', '{"workflows":[]}'::jsonb)`);
    a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET });
    t('atualizar com registry → manifesto 2026-07', a.status === 200 && a.body.version === '2026-07');
    a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET, currentVersion: '2026-07' });
    t('atualizar ja na versao → 200 atualizado:true (sem 304/body)', a.status === 200 && a.body.atualizado === true);
    await pool.query('UPDATE buyers SET status=$1 WHERE provisioning_id=$2', ['canceled', provId]);
    a = await handleAtualizar(pool, { provisioningId: provId, updateToken: tok, masterSecret: SECRET });
    t('atualizar assinatura cancelada → 403', a.status === 403);
  } finally {
    await pool.end();
  }
} else {
  console.log('⏭️  (handlers) testes de integracao com banco: SKIP (defina TEST_DATABASE_URL)');
}
done();
