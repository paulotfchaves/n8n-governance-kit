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
const cookie = su.cookie;

// 2. mintar API key ANTES da troca, para checar depois se sobrevive
const sc = await rest('GET', '/api-keys/scopes', null, cookie);
const ak = await rest('POST', '/api-keys', { label: 'spike', expiresAt: null, scopes: sc.j.data || sc.j }, cookie);
rec('api-keys (antes da troca)', ak);
const apiKey = ak.j?.data?.rawApiKey || ak.j?.data?.apiKey;

// 3. tentar trocar o e-mail — variantes de payload, porque a forma exata é o que queremos descobrir
rec('PATCH /me (email + currentPassword)', await rest('PATCH', '/me', { email: NEW_EMAIL, firstName: 'Admin', lastName: 'Loja', currentPassword: OLD_PW }, cookie));
rec('PATCH /me (email sem currentPassword)', await rest('PATCH', '/me', { email: NEW_EMAIL, firstName: 'Admin', lastName: 'Loja' }, cookie));

// 4. tentar trocar a senha
rec('PATCH /me/password', await rest('PATCH', '/me/password', { currentPassword: OLD_PW, newPassword: NEW_PW }, cookie));

// 5. quem sou eu agora?
rec('GET /me (depois)', await rest('GET', '/me', null, cookie));

// 6. login com as credenciais novas funciona?
rec('POST /login (credenciais novas)', await rest('POST', '/login', { emailOrLdapLoginId: NEW_EMAIL, password: NEW_PW }));

// 7. a API key sobreviveu à troca?
if (apiKey) {
  const r = await fetch(`${url}/api/v1/workflows?limit=1`, { headers: { 'X-N8N-API-KEY': apiKey } });
  console.log(`${r.ok ? 'OK ' : 'FAIL'} api-key sobreviveu → HTTP ${r.status}`);
  out.push({ name: 'api-key pos-troca', status: r.status, ok: r.ok });
}

console.log('\n--- RESUMO ---');
console.log(JSON.stringify(out, null, 2));
