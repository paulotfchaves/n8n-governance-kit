import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { handleHublaWebhook, handleSolicitar, handleStatus, handleAtualizar, handleProvisionStart } from '../lib/handlers.mjs';
import { deriveUpdateToken } from '../lib/identity.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('handlers');
const SECRET = 'master-secret-de-teste-32-bytes-aqui-ok';

// Este arquivo valida o gate PAGO (comprador em `buyers`). O modo grátis (default) tem suite
// própria em test-free-mode.mjs; aqui forçamos REQUIRE_PURCHASE=1 para exercitar o gate de sempre.
// Escopado ao arquivo: guardamos o valor original e restauramos no fim (ver antes do `done()`),
// pra um futuro assert de modo grátis adicionado neste arquivo não herdar modo pago em silêncio.
const ORIGINAL_REQUIRE_PURCHASE = process.env.REQUIRE_PURCHASE;
process.env.REQUIRE_PURCHASE = '1';

// --- PURO (sem banco): branches de auth/validacao, os criticos de seguranca ---
let r = await handleHublaWebhook(null, { token: 'errado', expectedToken: 'certo', body: {} });
t('hubla token errado → 401 (antes de tocar o banco)', r.status === 401);

r = await handleSolicitar(null, { email: 'sem-arroba' });
t('solicitar email invalido → 400', r.status === 400 && r.body.reason === 'email_invalido');

r = await handleAtualizar(null, { provisioningId: 'P1', updateToken: 'errado', masterSecret: SECRET });
t('atualizar update_token errado → 401', r.status === 401);

// --- handleProvisionStart: gate puro (stubs injetados, sem banco) ---
const WL = { provisioning_id: 'B1', email: 'a@b.com', status: 'whitelisted', plano: 'default' };
const okDeps = (started = []) => ({ getBuyer: async () => WL, checkLimit: async () => ({ allowed: true }), startBackground: (a) => { started.push(a); return 'PROVX'; } });

r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja', railway_token: 'rw' }, okDeps());
t('provision ok → 202 + provision_id', r.status === 202 && r.body.provision_id === 'PROVX');
r = await handleProvisionStart(null, { email: 'a@b.com', railway_token: 'rw' }, okDeps());
t('provision sem name → 400', r.status === 400);
r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja' }, okDeps());
t('provision sem railway_token → 400', r.status === 400);
r = await handleProvisionStart(null, { email: 'sem-arroba', name: 'Loja', railway_token: 'rw' }, okDeps());
t('provision email invalido → 400 email_invalido', r.status === 400 && r.body.error === 'email_invalido');
r = await handleProvisionStart(null, { email: 'x@y.com', name: 'Loja', railway_token: 'rw' }, { getBuyer: async () => null, checkLimit: async () => ({ allowed: true }), startBackground: () => 'X' });
t('provision nao-assinante → 403', r.status === 403 && r.body.reason === 'nao_assinante');
r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja', railway_token: 'rw' }, { getBuyer: async () => ({ ...WL, status: 'canceled' }), checkLimit: async () => ({ allowed: true }), startBackground: () => 'X' });
t('provision assinatura cancelada → 403 nao_elegivel', r.status === 403 && r.body.reason === 'nao_elegivel_canceled');
r = await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja', railway_token: 'rw' }, { getBuyer: async () => WL, checkLimit: async () => ({ allowed: false, count: 3, limit: 3 }), startBackground: () => 'X' });
t('provision limite excedido → 429', r.status === 429 && r.body.limit === 3);
const started = [];
await handleProvisionStart(null, { email: 'a@b.com', name: 'Loja X', railway_token: 'rwtok', workspace_id: 'ws1' }, okDeps(started));
t('startBackground recebe buyer+projectName+railwayToken+workspace', started[0].buyer === WL && started[0].projectName === 'Loja X' && started[0].railwayToken === 'rwtok' && started[0].workspaceId === 'ws1');
t('token Railway nao aparece na resposta', !JSON.stringify(r.body).includes('rwtok'));

// --- handleStatus: claim atomico da credencial (pool falso, distingue por SQL) ---
{
  // Estado da credencial fora da linha "publica": o SELECT geral NAO seleciona essas colunas
  // (handlers.mjs), entao o mock nao pode devolve-las — se devolvesse, uma regressao que servisse a
  // senha pela query geral passaria todos os asserts.
  let cred = { email: 'a@b.c', password: 'A9segredo1z' };
  const publicRow = {
    id: 'p1', state: 'ready', phases: [], n8n_url: 'https://x.up.railway.app', download_token: 'tok',
  };
  const seen = [];
  // Normaliza espacos e o espacamento de `=` antes de discriminar: a distincao e semantica
  // (instrucao que apaga as colunas de credencial), nao um fragmento literal de SQL formatado.
  const isClaim = (sql) => {
    const s = String(sql).replace(/\s+/g, ' ').replace(/\s*=\s*/g, '=').trim();
    return /^UPDATE\b/i.test(s) && /n8n_owner_email=NULL/i.test(s) && /n8n_owner_password=NULL/i.test(s);
  };
  const pool = {
    // Distingue as duas queries pelo SQL, nao pela ordem de chamada. O claim so devolve linha
    // enquanto a credencial ainda estiver presente — depois disso simula 0 linhas, como o
    // `AND p.n8n_owner_email IS NOT NULL` faria no Postgres real.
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
  t('1a leitura devolve a senha', first.body.n8n_owner?.password === 'A9segredo1z');
  t('1a leitura devolve o email do owner', first.body.n8n_owner?.email === 'a@b.c');
  t('query geral nao menciona as colunas de credencial', !/n8n_owner_(email|password)/i.test(seen[0]));

  const second = await handleStatus(pool, 'p1');
  t('2a leitura devolve n8n_owner null', second.body.n8n_owner === null);
  t('2a leitura ainda devolve o resto', second.body.n8n_url === 'https://x.up.railway.app'
    && second.body.state === 'ready' && Array.isArray(second.body.phases) && second.body.download_url === '/api/download/tok');
}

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

// Restaura o valor original — sem isto, qualquer assert de modo grátis adicionado depois deste
// ponto (neste arquivo ou em outro executado no mesmo processo) rodaria em modo pago por engano.
if (ORIGINAL_REQUIRE_PURCHASE === undefined) delete process.env.REQUIRE_PURCHASE;
else process.env.REQUIRE_PURCHASE = ORIGINAL_REQUIRE_PURCHASE;

done();
