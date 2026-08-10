// spike-owner-swap.mjs — descobre se dá para trocar email+senha do owner via API interna do n8n.
// Roda contra n8n local: node spike-owner-swap.mjs http://localhost:5678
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

// 1. owner-setup igual ao provisionador faz hoje
const su = await rest('POST', '/owner/setup', { email: OLD_EMAIL, firstName: 'Admin', lastName: 'Loja', password: OLD_PW });
rec('owner/setup', su);
if (!su.ok) { console.error('owner-setup falhou — spike inconclusivo'); process.exit(2); }
let cookie = su.cookie;

// 2. mintar API key ANTES da troca, para checar depois se sobrevive
const sc = await rest('GET', '/api-keys/scopes', null, cookie);
if (sc.cookie) cookie = sc.cookie;
const ak = await rest('POST', '/api-keys', { label: 'spike', expiresAt: null, scopes: sc.j.data || sc.j }, cookie);
rec('api-keys (antes da troca)', ak);
if (ak.cookie) cookie = ak.cookie;
const apiKey = ak.j?.data?.rawApiKey || ak.j?.data?.apiKey;

// 3. tentar trocar o e-mail — variantes de payload, porque a forma exata é o que queremos descobrir.
// n8n rotaciona o cookie de sessão (n8n-auth) a cada mutação bem-sucedida em /rest/me — cada chamada
// abaixo precisa usar o cookie devolvido pela chamada anterior, não um cookie estático.
const emailChange = await rest('PATCH', '/me', { email: NEW_EMAIL, firstName: 'Admin', lastName: 'Loja', currentPassword: OLD_PW }, cookie);
rec('PATCH /me (email + currentPassword)', emailChange);
if (emailChange.cookie) cookie = emailChange.cookie;

const emailChangeNoPw = await rest('PATCH', '/me', { email: NEW_EMAIL, firstName: 'Admin', lastName: 'Loja' }, cookie);
rec('PATCH /me (email sem currentPassword)', emailChangeNoPw);
if (emailChangeNoPw.cookie) cookie = emailChangeNoPw.cookie;

// 4. tentar trocar a senha
const pwChange = await rest('PATCH', '/me/password', { currentPassword: OLD_PW, newPassword: NEW_PW }, cookie);
rec('PATCH /me/password', pwChange);
if (pwChange.cookie) cookie = pwChange.cookie;

// 5. quem sou eu agora? GET /rest/me não existe no n8n 2.33.7 (404 sempre) — a rota real é GET /rest/login
const whoAmI = await rest('GET', '/login', null, cookie);
rec('GET /login (quem sou eu, depois)', whoAmI);
if (whoAmI.cookie) cookie = whoAmI.cookie;

// 6. login com as credenciais novas funciona?
const loginNew = await rest('POST', '/login', { emailOrLdapLoginId: NEW_EMAIL, password: NEW_PW });
rec('POST /login (credenciais novas)', loginNew);

// 7. a API key sobreviveu à troca?
let apiKeyAfter = { ok: false, status: 0 };
if (apiKey) {
  const r = await fetch(`${url}/api/v1/workflows?limit=1`, { headers: { 'X-N8N-API-KEY': apiKey } });
  apiKeyAfter = { ok: r.ok, status: r.status };
  console.log(`${r.ok ? 'OK ' : 'FAIL'} api-key sobreviveu → HTTP ${r.status}`);
  out.push({ name: 'api-key pos-troca', status: r.status, ok: r.ok });
}

console.log('\n--- RESUMO ---');
console.log(JSON.stringify(out, null, 2));

// --- Veredito: os 4 critérios que este spike existe para responder ---
console.log('\n--- VEREDITO ---');
let fails = 0;
const t = (name, condition) => { if (!condition) fails++; console.log(`${condition ? '✅' : '❌'} ${name}`); };

t('troca de e-mail retorna 2xx', emailChange.ok);
t('troca de senha retorna 2xx', pwChange.ok);
t('login com e-mail e senha NOVOS retorna 2xx', loginNew.ok);
t('API key mintada ANTES da troca ainda autentica em /api/v1/workflows', apiKeyAfter.ok);

console.log(`\n${fails === 0 ? '🎉 VIÁVEL — os 4 critérios passaram' : `💥 ${fails} CRITÉRIO(S) FALHARAM`}`);
process.exit(fails === 0 ? 0 : 1);
