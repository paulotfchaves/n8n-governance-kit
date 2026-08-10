// test-purge.mjs — retenção declarada de PII: purga condicional da credencial do owner, retenção por
// idade de requests/credenciais, IP fora da coleta, e e-mail/name cru fora dos logs do provision.
// Casos 1-5 batem no Postgres real (SQL puro; só testa de verdade contra o banco). Sem
// TEST_DATABASE_URL eles fazem SKIP, como os demais testes de integração do serviço.
// Caso 6 stuba `globalThis.fetch` (mesmo padrão de test-license-phase) e não precisa de banco.
// Roda: node control-plane/control-service/test/test-purge.mjs
import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { purgeProvisionPii, purgeOldRequests, purgeStaleCredentials } from '../lib/purge.mjs';
import { recordRequest } from '../lib/provision-requests.mjs';
import { provision } from '../../provisioner/railway-provision.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('purge');

// ---------------------------------------------------------------------------
// Casos 1-5: banco real (SQL). Sem TEST_DATABASE_URL → SKIP dos casos de banco.
// ---------------------------------------------------------------------------
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runMigrations(pool);
    await pool.query('TRUNCATE provisions, provision_requests CASCADE');

    // Caso 1: password NULL (swap completo) → limpa email + request_ip legado, escopado ao id, sem
    // tocar download_token.
    await pool.query(
      `INSERT INTO provisions (id, request_ip, n8n_owner_email, n8n_owner_password, download_token)
       VALUES ('purge-me', '9.9.9.9', 'real@user.com', NULL, 'tok-keep')`,
    );
    await pool.query(
      `INSERT INTO provisions (id, request_ip, n8n_owner_email, n8n_owner_password, download_token)
       VALUES ('outra', '1.1.1.1', 'outro@user.com', NULL, 'tok-outra')`,
    );
    const p1 = await purgeProvisionPii(pool, 'purge-me');
    t('caso1: purgeProvisionPii devolve purged:true quando password é NULL', p1.purged === true);
    const row1 = (await pool.query('SELECT n8n_owner_email, request_ip, download_token FROM provisions WHERE id=$1', ['purge-me'])).rows[0];
    t('caso1: n8n_owner_email zerado', row1.n8n_owner_email === null);
    t('caso1: request_ip legado zerado', row1.request_ip === null);
    t('caso1: download_token intacto', row1.download_token === 'tok-keep');
    const outra = (await pool.query('SELECT n8n_owner_email FROM provisions WHERE id=$1', ['outra'])).rows[0];
    t('caso1: escopado ao provisionId (outra linha intacta)', outra.n8n_owner_email === 'outro@user.com');

    // Caso 2: password NÃO-nula (senha show-once) → não limpa nada, purged:false.
    await pool.query(
      `INSERT INTO provisions (id, request_ip, n8n_owner_email, n8n_owner_password, download_token)
       VALUES ('keep-cred', '2.2.2.2', 'show@once.com', 'A9senhaGerada1z', 'tok2')`,
    );
    const p2 = await purgeProvisionPii(pool, 'keep-cred');
    t('caso2: purgeProvisionPii devolve purged:false quando password NÃO é NULL', p2.purged === false);
    const row2 = (await pool.query('SELECT n8n_owner_email, n8n_owner_password, request_ip FROM provisions WHERE id=$1', ['keep-cred'])).rows[0];
    t('caso2: credencial show-once sobrevive (email)', row2.n8n_owner_email === 'show@once.com');
    t('caso2: credencial show-once sobrevive (password)', row2.n8n_owner_password === 'A9senhaGerada1z');
    t('caso2: request_ip preservado enquanto a credencial vive', row2.request_ip === '2.2.2.2');

    // Caso 3: purgeOldRequests deleta por created_at e devolve contagem.
    await pool.query('TRUNCATE provision_requests');
    await pool.query(
      `INSERT INTO provision_requests (email, created_at) VALUES
        ('velho1@x.com', now() - interval '40 days'),
        ('velho2@x.com', now() - interval '31 days'),
        ('novo@x.com',   now() - interval '5 days')`,
    );
    const p3 = await purgeOldRequests(pool, 30);
    t('caso3: purgeOldRequests devolve contagem de deletados', p3.deleted === 2);
    const remaining = (await pool.query('SELECT count(*)::int n FROM provision_requests')).rows[0].n;
    t('caso3: só a request recente sobra', remaining === 1);

    // Caso 4: purgeStaleCredentials zera credencial por idade de updated_at e devolve contagem.
    await pool.query('TRUNCATE provisions CASCADE');
    await pool.query(
      `INSERT INTO provisions (id, n8n_owner_email, n8n_owner_password, download_token, n8n_url, updated_at) VALUES
        ('stale', 'stale@x.com', 'A9velha1z', 'dtok', 'https://a.up.railway.app', now() - interval '80 hours'),
        ('fresca', 'fresca@x.com', 'A9nova1z', 'dtok2', 'https://b.up.railway.app', now() - interval '1 hour')`,
    );
    const p4 = await purgeStaleCredentials(pool, 72);
    t('caso4: purgeStaleCredentials devolve contagem', p4.purged === 1);
    const stale = (await pool.query('SELECT n8n_owner_email, n8n_owner_password, download_token, n8n_url FROM provisions WHERE id=$1', ['stale'])).rows[0];
    t('caso4: credencial velha zerada (email)', stale.n8n_owner_email === null);
    t('caso4: credencial velha zerada (password)', stale.n8n_owner_password === null);
    t('caso4: download_token NUNCA purgado', stale.download_token === 'dtok');
    t('caso4: n8n_url NUNCA purgado', stale.n8n_url === 'https://a.up.railway.app');
    const fresca = (await pool.query('SELECT n8n_owner_email FROM provisions WHERE id=$1', ['fresca'])).rows[0];
    t('caso4: credencial recente intacta', fresca.n8n_owner_email === 'fresca@x.com');

    // Caso 5: recordRequest grava NULL em request_ip mesmo recebendo IP.
    await pool.query('TRUNCATE provision_requests');
    const id5 = await recordRequest(pool, { request_ip: '8.8.8.8', email: 'a@b.com', project_name: 'X', user_agent: 'ua', gate_result: 'free_mode' });
    const rec = (await pool.query('SELECT request_ip, email FROM provision_requests WHERE id=$1', [id5])).rows[0];
    t('caso5: recordRequest grava NULL em request_ip mesmo recebendo IP', rec.request_ip === null);
    t('caso5: recordRequest ainda grava o resto (email)', rec.email === 'a@b.com');
  } finally {
    await pool.end();
  }
} else {
  console.log('⏭️  (purge) casos 1-5 de banco: SKIP (defina TEST_DATABASE_URL)');
}

// ---------------------------------------------------------------------------
// Caso 6: logs. Com fetch stubado (padrão de test-license-phase), a saída de log() do provision não
// contém o e-mail do owner nem o `name` cru — só o slug. Sem banco.
// O `name` carrega maiúsculas/espaços/acento pra que "só o slug" seja verificável: se o log tivesse
// o name cru, apareceria "Minha Loja Legal Ção"; o slug é "minha-loja-legal-cao".
// ---------------------------------------------------------------------------
{
  const NAME = 'Minha Loja Legal Ção';
  const SLUG = 'minha-loja-legal-cao';
  const OWNER_EMAIL = 'cliente.real@gmail.com';
  const OWNER_PW = 'Escolhida99';
  const HOST = 'minha-loja-production.up.railway.app';

  // Zera os sleeps do provision (poll de deploy, waitForN8n) — o teste não deve esperar em relógio real.
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => realSetTimeout(fn, 0);

  // Stub do fetch: cobre Railway GraphQL + healthz + n8n REST. Devolve 2xx em tudo, com o mínimo de
  // shape que cada passo do provision lê. O swap de identidade responde 2xx nas duas metades → o
  // caminho que chega em `(owner: ...)` na linha do log final.
  const realFetch = globalThis.fetch;
  const jsonReply = (body) => ({ ok: true, status: 200, headers: { get: () => 'n8n-auth=T1' }, json: async () => body, text: async () => '' });
  globalThis.fetch = async (target, init = {}) => {
    const u = String(target);
    // Railway GraphQL (backboard) — discrimina pela query no body.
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
  t('caso6: o slug aparece no log (diagnóstico legítimo)', blob.includes(SLUG));
  t('caso6: o e-mail do owner NUNCA aparece no log', !blob.includes(OWNER_EMAIL));
  t('caso6: o `name` cru NUNCA aparece no log', !blob.includes(NAME));
  // sanidade: o provision realmente chegou ao fim (sem erro), senão o teste seria vácuo.
  t('caso6: provision rodou até o fim (sem erro de stub)', !blob.includes('__ERRO__'));
}

done();
