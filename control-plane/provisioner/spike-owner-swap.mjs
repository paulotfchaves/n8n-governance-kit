// spike-owner-swap.mjs — discovers whether owner email+password can be swapped via n8n's internal API.
// Run against a local n8n: node spike-owner-swap.mjs http://localhost:5678
const url = (process.argv[2] || 'http://localhost:5678').replace(/\/$/, '');

async function rest(method, path, body, cookie) {
  const headers = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${url}/rest${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, j, cookie: setCookie ? setCookie.split(';')[0] : null };
}

const OLD_EMAIL = 'alias-abc123@example.invalid';
const OLD_PW = 'A9spikeSeed01z';
const NEW_EMAIL = 'cliente-real@example.com';
const NEW_PW = 'Escolhida99';

const out = [];
const rec = (name, r) => { out.push({ name, status: r.status, ok: r.ok, body: r.j }); console.log(`${r.ok ? 'OK ' : 'FAIL'} ${name} → HTTP ${r.status}`, JSON.stringify(r.j).slice(0, 300)); };

// 1. owner-setup identical to what the provisioner does today
const su = await rest('POST', '/owner/setup', { email: OLD_EMAIL, firstName: 'Admin', lastName: 'Loja', password: OLD_PW });
rec('owner/setup', su);
if (!su.ok) { console.error('owner-setup failed — spike inconclusive'); process.exit(2); }
let cookie = su.cookie;

// 2. mint API key BEFORE the swap, to check afterwards whether it survives
const sc = await rest('GET', '/api-keys/scopes', null, cookie);
if (sc.cookie) cookie = sc.cookie;
const ak = await rest('POST', '/api-keys', { label: 'spike', expiresAt: null, scopes: sc.j.data || sc.j }, cookie);
rec('api-keys (antes da troca)', ak);
if (ak.cookie) cookie = ak.cookie;
const apiKey = ak.j?.data?.rawApiKey || ak.j?.data?.apiKey;

// 3. attempt to swap the email — payload variants, because the exact form is what we want to discover.
// n8n rotates the session cookie (n8n-auth) on every successful mutation to /rest/me — each call
// below must use the cookie returned by the previous call, not a static cookie.
const emailChange = await rest('PATCH', '/me', { email: NEW_EMAIL, firstName: 'Admin', lastName: 'Loja', currentPassword: OLD_PW }, cookie);
rec('PATCH /me (email + currentPassword)', emailChange);
if (emailChange.cookie) cookie = emailChange.cookie;

const emailChangeNoPw = await rest('PATCH', '/me', { email: NEW_EMAIL, firstName: 'Admin', lastName: 'Loja' }, cookie);
rec('PATCH /me (email sem currentPassword)', emailChangeNoPw);
if (emailChangeNoPw.cookie) cookie = emailChangeNoPw.cookie;

// 4. attempt to swap the password
const pwChange = await rest('PATCH', '/me/password', { currentPassword: OLD_PW, newPassword: NEW_PW }, cookie);
rec('PATCH /me/password', pwChange);
if (pwChange.cookie) cookie = pwChange.cookie;

// 5. who am I now? GET /rest/me does not exist in n8n 2.33.7 (always 404) — the real route is GET /rest/login
const whoAmI = await rest('GET', '/login', null, cookie);
rec('GET /login (quem sou eu, depois)', whoAmI);
if (whoAmI.cookie) cookie = whoAmI.cookie;

// 6. does login with the new credentials work?
const loginNew = await rest('POST', '/login', { emailOrLdapLoginId: NEW_EMAIL, password: NEW_PW });
rec('POST /login (credenciais novas)', loginNew);

// 7. did the API key survive the swap?
let apiKeyAfter = { ok: false, status: 0 };
if (apiKey) {
  const r = await fetch(`${url}/api/v1/workflows?limit=1`, { headers: { 'X-N8N-API-KEY': apiKey } });
  apiKeyAfter = { ok: r.ok, status: r.status };
  console.log(`${r.ok ? 'OK ' : 'FAIL'} api-key survived → HTTP ${r.status}`);
  out.push({ name: 'api-key post-swap', status: r.status, ok: r.ok });
}

console.log('\n--- RESUMO ---');
console.log(JSON.stringify(out, null, 2));

// --- Verdict: the 4 criteria this spike exists to answer ---
console.log('\n--- VERDICT ---');
let fails = 0;
const t = (name, condition) => { if (!condition) fails++; console.log(`${condition ? '✅' : '❌'} ${name}`); };

t('email swap returns 2xx', emailChange.ok);
t('password swap returns 2xx', pwChange.ok);
t('login with NEW email and password returns 2xx', loginNew.ok);
t('API key minted BEFORE swap still authenticates at /api/v1/workflows', apiKeyAfter.ok);

console.log(`\n${fails === 0 ? '🎉 VIABLE — all 4 criteria passed' : `💥 ${fails} CRITERIA FAILED`}`);
process.exit(fails === 0 ? 0 : 1);
