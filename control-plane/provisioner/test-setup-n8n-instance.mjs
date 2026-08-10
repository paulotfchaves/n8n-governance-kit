// test-setup-n8n-instance.mjs — license phase + owner identity swap.
// The license phase must reflect licenseActivated, not be statically green. And the three outcomes of the
// identity swap (plus the fetch throw path) must be exercised: `n8nRest` is not injectable, but
// calls the GLOBAL `fetch` — stubbing `globalThis.fetch` covers everything without changing any production signature.
// Run: node control-plane/provisioner/test-setup-n8n-instance.mjs
import { licensePhaseStatus, setupN8nInstance } from './railway-provision.mjs';

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };

t('license activated → done', licensePhaseStatus(true) === 'done');
t('license not activated → skipped, not done', licensePhaseStatus(false) === 'skipped');

// ---------------------------------------------------------------------------
// owner identity swap — 3 outcomes + the network throw path
// ---------------------------------------------------------------------------
const USER_EMAIL = 'joao.silva@empresa.com.br';
const USER_PW = 'Escolhida99';
const DOMAIN = 'equipe-invisivel.app';

const reply = (status, body = {}, cookie = null) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (h) => (h.toLowerCase() === 'set-cookie' ? cookie : null) },
  json: async () => body,
});

// `swap` only controls what happens in the two swap calls; all other setup calls respond 2xx,
// so each case isolates exactly the half that fails.
function stubFetch(swap) {
  return async (url, init = {}) => {
    const path = String(url).split('/rest')[1] || '';
    const method = init.method || 'GET';
    if (path === '/owner/setup') return reply(200, {}, 'n8n-auth=T0');
    if (path === '/api-keys/scopes') return reply(200, { data: ['workflow:read'] });
    if (path === '/api-keys') return reply(200, { data: { rawApiKey: 'API-KEY' } });
    if (path === '/mcp/settings') return reply(200, {});
    if (path === '/mcp/api-key') return reply(200, { data: { apiKey: 'MCP-TOKEN' } });
    if (path.startsWith('/license')) return reply(200, {});
    if (method === 'PATCH' && path === '/me') return swap.me();
    if (method === 'PATCH' && path === '/me/password') return swap.pw();
    return reply(404, {});
  };
}

const ok2xx = () => reply(200, {}, 'n8n-auth=T1');
const run = async (swap) => {
  const real = globalThis.fetch;
  globalThis.fetch = stubFetch(swap);
  const logs = [];
  try {
    const r = await setupN8nInstance('https://x.up.railway.app', 'loja', {
      ownerEmail: USER_EMAIL, ownerPassword: USER_PW, ownerDomain: DOMAIN, log: (m) => logs.push(m),
    });
    return { r, logs, threw: null };
  } catch (e) {
    return { r: null, logs, threw: e };
  } finally {
    globalThis.fetch = real; // never lets the stub leak into subsequent tests
  }
};

// 1) both halves succeed → login is the user's email, no password to return
{
  const { r } = await run({ me: ok2xx, pw: ok2xx });
  t('swap ok: returns the user email', r.ownerEmail === USER_EMAIL);
  t('swap ok: does not return password (user password already applies)', r.ownerPassword === null);
}

// 2) email swapped, password did not → user's email + GENERATED password (the one that opens the instance)
{
  const { r, logs } = await run({ me: ok2xx, pw: () => reply(400, {}) });
  t('partial swap: returns the user email', r.ownerEmail === USER_EMAIL);
  t('partial swap: returns the generated password, not the chosen one',
    typeof r.ownerPassword === 'string' && r.ownerPassword.length > 8 && r.ownerPassword !== USER_PW);
  t('partial swap: failure goes to the log', logs.some((m) => m.includes('email=true') && m.includes('senha=false')));
}

// 3) neither half swapped → generated credential intact (identical to the paid path)
{
  const { r } = await run({ me: () => reply(400, {}), pw: ok2xx });
  t('failed swap: returns the generated email (alias), not the user email',
    r.ownerEmail !== USER_EMAIL && r.ownerEmail.endsWith(`@${DOMAIN}`));
  t('failed swap: returns the generated password', typeof r.ownerPassword === 'string' && r.ownerPassword !== USER_PW);
}

// 4) REGRESSION (the bug this cycle closes): fetch THROWS mid-swap. Before, the exception escaped from
// `swapOwnerIdentity` into `provision()`'s catch, which deletes the project — 12 min of work and a
// community license already consumed, all lost. Now it must degrade like case 3, with no exception at all.
{
  const boom = () => { throw new TypeError('fetch failed'); };
  const { r, threw, logs } = await run({ me: boom, pw: boom });
  t('fetch throwing: NO exception escapes setupN8nInstance', threw === null);
  t('fetch throwing: degrades to generated credential (project survives)',
    !!r && r.ownerEmail !== USER_EMAIL && r.ownerEmail.endsWith(`@${DOMAIN}`) && typeof r.ownerPassword === 'string');
  t('fetch throwing: project keys remain valid', !!r && r.apiKey === 'API-KEY' && r.mcpToken === 'MCP-TOKEN');
  t('fetch throwing: network failure appears in log', logs.some((m) => m.includes('rede') && m.includes('fetch failed')));
}

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`}`);
process.exit(fails === 0 ? 0 : 1);
