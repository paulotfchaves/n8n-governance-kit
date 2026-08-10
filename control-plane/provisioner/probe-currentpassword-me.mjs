// probe-currentpassword-me.mjs — isola UMA pergunta que o spike original deixou não testada:
// com um cookie de sessão válido e recém-rotacionado, PATCH /rest/me tem sucesso quando
// `currentPassword` é omitido e o e-mail alvo é genuinamente diferente do atual?
//
// Por que este probe existe: o spike original (spike-owner-swap.mjs) tinha duas execuções
// que pareciam responder essa pergunta, mas nenhuma das duas isolava a variável:
//   - No run com bug de cookie estático, a chamada SEM currentPassword reusava um cookie
//     JÁ INVALIDADO pela rotação da chamada anterior → o 401 observado era falha de auth,
//     não evidência sobre o campo currentPassword.
//   - No run corrigido, a chamada SEM currentPassword rodou DEPOIS que o e-mail já tinha
//     sido trocado pela chamada anterior (COM currentPassword) para o mesmo valor-alvo →
//     o 200 observado foi um no-op (e-mail já era esse), não prova que o campo é opcional.
//
// Controles críticos deste probe (as duas causas acima, endereçadas diretamente):
//   1. O cookie usado em CADA chamada PATCH /me vem da resposta IMEDIATAMENTE anterior
//      (owner/setup ou POST /login), nunca de uma chamada mais antiga.
//   2. O e-mail alvo de CADA chamada é genuinamente diferente do e-mail atual da conta
//      naquele momento — nunca um no-op.
//
// Roda as duas variantes (sem e com currentPassword) em sequência, na mesma instância,
// contra e-mails-alvo distintos, para comparação direta.
//
// Uso (instância n8n fresca e isolada):
//   docker run -d --name n8n-probe -p 5678:5678 -e N8N_DIAGNOSTICS_ENABLED=false n8nio/n8n
//   until curl -sf http://localhost:5678/healthz >/dev/null; do sleep 2; done
//   node control-plane/provisioner/probe-currentpassword-me.mjs http://localhost:5678
//   docker rm -f n8n-probe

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

const EMAIL_A = 'probe-a@example.invalid';
const PW_A = 'A9probeSeed01z';
const EMAIL_B = 'probe-b@example.invalid'; // alvo da variante SEM currentPassword
const EMAIL_C = 'probe-c@example.invalid'; // alvo da variante COM currentPassword (distinto de A e B)

const out = [];
const rec = (name, r) => {
  out.push({ name, status: r.status, ok: r.ok, body: r.j });
  console.log(`${r.ok ? 'OK ' : 'FAIL'} ${name} → HTTP ${r.status}`, JSON.stringify(r.j).slice(0, 300));
};

// 1. owner/setup — cria a conta e devolve o primeiro cookie da sessão.
const su = await rest('POST', '/owner/setup', { email: EMAIL_A, firstName: 'Probe', lastName: 'User', password: PW_A });
rec('owner/setup', su);
if (!su.ok) { console.error('owner/setup falhou — probe inconclusivo'); process.exit(2); }

// 2. VARIANTE 1 — PATCH /me SEM currentPassword, e-mail A → B (genuinamente novo).
// Cookie: exatamente o devolvido por owner/setup, a chamada imediatamente anterior.
const noPw = await rest('PATCH', '/me', { email: EMAIL_B, firstName: 'Probe', lastName: 'User' }, su.cookie);
rec('PATCH /me (SEM currentPassword, email A→B)', noPw);

const currentEmail = noPw.ok ? EMAIL_B : EMAIL_A;

// Independente do resultado da variante 1, a senha nunca mudou (PATCH /me não mexe em senha).
// Para garantir que a variante 2 recebe um cookie genuinamente fresco — em vez de assumir que
// o cookie da variante 1 ainda é válido — refaz login explícito com as credenciais corretas
// para o estado atual da conta. O Set-Cookie dessa resposta de login é a chamada imediatamente
// anterior à variante 2, satisfazendo o mesmo controle de frescor.
const relogin = await rest('POST', '/login', { emailOrLdapLoginId: currentEmail, password: PW_A });
rec(`POST /login (cookie fresco para a variante 2, e-mail atual=${currentEmail})`, relogin);
if (!relogin.ok) { console.error('relogin falhou — não dá para isolar a variante 2 com cookie garantidamente fresco'); process.exit(2); }

// 3. VARIANTE 2 — PATCH /me COM currentPassword, e-mail currentEmail → C (genuinamente novo,
// distinto tanto de A quanto de B, então é novo-alvo em qualquer ramo).
const withPw = await rest('PATCH', '/me', { email: EMAIL_C, firstName: 'Probe', lastName: 'User', currentPassword: PW_A }, relogin.cookie);
rec(`PATCH /me (COM currentPassword, email ${currentEmail}→C)`, withPw);

console.log('\n--- RESUMO ---');
console.log(JSON.stringify(out, null, 2));

console.log('\n--- CONCLUSÃO ---');
console.log(`Variante SEM currentPassword (A→B): HTTP ${noPw.status} (${noPw.ok ? 'sucesso' : 'falhou'})`);
console.log(`Variante COM currentPassword (${currentEmail}→C): HTTP ${withPw.status} (${withPw.ok ? 'sucesso' : 'falhou'})`);
