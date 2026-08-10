// probe-currentpassword-me.mjs — isolates ONE question the original spike left untested:
// with a valid, freshly rotated session cookie, does PATCH /rest/me succeed when
// `currentPassword` is omitted and the target email is genuinely different from the current one?
//
// Why this probe exists: the original spike (spike-owner-swap.mjs) had two runs that
// appeared to answer this question, but neither one isolated the variable:
//   - In the run with the static-cookie bug, the call WITHOUT currentPassword reused a cookie
//     ALREADY INVALIDATED by the previous call's rotation → the observed 401 was an auth failure,
//     not evidence about the currentPassword field.
//   - In the corrected run, the call WITHOUT currentPassword ran AFTER the email had already been
//     swapped by the previous call (WITH currentPassword) to the same target value →
//     the observed 200 was a no-op (email was already that value), not proof the field is optional.
//
// Critical controls in this probe (the two causes above, directly addressed):
//   1. The cookie used in EACH PATCH /me call comes from the IMMEDIATELY preceding response
//      (owner/setup or POST /login), never from an older call.
//   2. The target email of EACH call is genuinely different from the account's current email
//      at that moment — never a no-op.
//
// Runs both variants (without and with currentPassword) in sequence, on the same instance,
// against distinct target emails, for direct comparison.
//
// Usage (fresh, isolated n8n instance):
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
const EMAIL_B = 'probe-b@example.invalid'; // target of the WITHOUT currentPassword variant
const EMAIL_C = 'probe-c@example.invalid'; // target of the WITH currentPassword variant (distinct from A and B)

const out = [];
const rec = (name, r) => {
  out.push({ name, status: r.status, ok: r.ok, body: r.j });
  console.log(`${r.ok ? 'OK ' : 'FAIL'} ${name} → HTTP ${r.status}`, JSON.stringify(r.j).slice(0, 300));
};

// 1. owner/setup — creates the account and returns the first session cookie.
const su = await rest('POST', '/owner/setup', { email: EMAIL_A, firstName: 'Probe', lastName: 'User', password: PW_A });
rec('owner/setup', su);
if (!su.ok) { console.error('owner/setup failed — probe inconclusive'); process.exit(2); }

// 2. VARIANT 1 — PATCH /me WITHOUT currentPassword, email A → B (genuinely new).
// Cookie: exactly what owner/setup returned, the immediately preceding call.
const noPw = await rest('PATCH', '/me', { email: EMAIL_B, firstName: 'Probe', lastName: 'User' }, su.cookie);
rec('PATCH /me (SEM currentPassword, email A→B)', noPw);

const currentEmail = noPw.ok ? EMAIL_B : EMAIL_A;

// Regardless of variant 1's result, the password never changed (PATCH /me does not touch the password).
// To guarantee that variant 2 receives a genuinely fresh cookie — instead of assuming that
// variant 1's cookie is still valid — we do an explicit re-login with the correct credentials
// for the account's current state. The Set-Cookie from that login response is the immediately
// preceding call to variant 2, satisfying the same freshness control.
const relogin = await rest('POST', '/login', { emailOrLdapLoginId: currentEmail, password: PW_A });
rec(`POST /login (cookie fresco para a variante 2, e-mail atual=${currentEmail})`, relogin);
if (!relogin.ok) { console.error('relogin failed — cannot isolate variant 2 with a guaranteed-fresh cookie'); process.exit(2); }

// 3. VARIANT 2 — PATCH /me WITH currentPassword, email currentEmail → C (genuinely new,
// distinct from both A and B, so it is a new target in any branch).
const withPw = await rest('PATCH', '/me', { email: EMAIL_C, firstName: 'Probe', lastName: 'User', currentPassword: PW_A }, relogin.cookie);
rec(`PATCH /me (COM currentPassword, email ${currentEmail}→C)`, withPw);

console.log('\n--- RESUMO ---');
console.log(JSON.stringify(out, null, 2));

console.log('\n--- CONCLUSION ---');
console.log(`Variant WITHOUT currentPassword (A→B): HTTP ${noPw.status} (${noPw.ok ? 'success' : 'failed'})`);
console.log(`Variant WITH currentPassword (${currentEmail}→C): HTTP ${withPw.status} (${withPw.ok ? 'success' : 'failed'})`);
