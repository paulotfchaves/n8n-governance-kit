// railway-provision.mjs — provisions n8n (queue: n8n + worker + postgres + redis) on a
// Railway account from the user's token. Adapted from a private reference repo (production-proven),
// generalised: workspace discovered from the token (not hardcoded), Railway-generated domain (no Cloudflare),
// no Z-API/Nuvemshop.
//
// Usage (token NEVER via argv — leaks into ps/history; read from env or stdin):
//   RAILWAY_TOKEN=xxx node railway-provision.mjs --name "Client X" [--workspace-id <id>] [--dry-run]
//   echo "$RAILWAY_TOKEN" | node railway-provision.mjs --name "Client X"     # via stdin
//   (in production the worker calls provision({token,...}) in-process — argv is never involved)
//
// VALIDATED E2E (2026-06-17) against real Railway: full create-path (projectCreate→templateDeployV2
// →poll→serviceDomainCreate→setN8nEnv), workspace discovery (me.workspaces{id name}), mintN8nApiKey.
// Requirement: ACCOUNT token (project token does NOT access me{}). Real run requires --i-confirmed-smoke-tested.

import { randomBytes } from 'node:crypto';

const GQL = 'https://backboard.railway.com/graphql/v2';
const TEMPLATE_CODE = 'n8n-with-workers';
const TEMPLATE_ID = 'f5053e64-b965-4cb5-bba6-cd4b49c6b04c'; // VALIDATED E2E 2026-08-10 (real provisioning run)
const NAME_MATCH = { primary: /^(primary|n8n)$/i, worker: /worker/i, postgres: /postgres/i, redis: /redis/i };

const slugify = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 40) || 'cliente';

async function gql(token, query, variables) {
  const res = await fetch(GQL, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (body.errors) throw new Error('Railway GraphQL: ' + JSON.stringify(body.errors));
  return body.data;
}

// Schema CONFIRMED by introspection (2026-06-16): me.workspaces is [Workspace]{id name} — no edges/node.
// "Not Authorized" on me{} = token is NOT an Account Token (project token cannot access me) → require Account Token.
async function resolveWorkspace(token, override) {
  if (override) return override;
  let d;
  try {
    d = await gql(token, `query{me{workspaces{id name}}}`);
  } catch (e) {
    if (/Not Authorized/i.test(e.message)) {
      throw new Error('Token rejected: use an ACCOUNT token (railway.com/account/tokens), not a project token.');
    }
    throw e;
  }
  const ws = d?.me?.workspaces || [];
  if (ws.length === 0) throw new Error('Token has no accessible workspace — generate an Account Token at railway.com/account/tokens.');
  return ws[0].id; // 1 workspace = use it; multiple = pass --workspace-id
}

async function createProject(token, workspaceId, name) {
  const d = await gql(token,
    `mutation($i:ProjectCreateInput!){projectCreate(input:$i){id primaryEnvironmentId}}`,
    { i: { name, workspaceId, defaultEnvironmentName: 'production' } });
  return { projectId: d.projectCreate.id, environmentId: d.projectCreate.primaryEnvironmentId };
}

async function deployTemplate(token, projectId, environmentId) {
  const tpl = await gql(token, `query($c:String!){template(code:$c){serializedConfig}}`, { c: TEMPLATE_CODE });
  await gql(token,
    `mutation($i:TemplateDeployV2Input!){templateDeployV2(input:$i){projectId workflowId}}`,
    { i: { templateId: TEMPLATE_ID, serializedConfig: tpl.template.serializedConfig, projectId, environmentId } });
}

async function discoverServices(token, projectId) {
  const d = await gql(token, `query($p:String!){project(id:$p){services{edges{node{id name}}}}}`, { p: projectId });
  const nodes = d.project.services.edges.map((e) => e.node);
  const out = {};
  for (const [key, rx] of Object.entries(NAME_MATCH)) {
    const hit = nodes.find((n) => rx.test(n.name));
    if (hit) out[key] = hit.id;
  }
  return out;
}

async function pollDeploy(token, projectId, environmentId, serviceId, { tries = 72, waitMs = 10000 } = {}) {
  const q = `query($p:String!,$e:String!,$s:String!){deployments(first:1,input:{projectId:$p,environmentId:$e,serviceId:$s}){edges{node{status}}}}`;
  for (let i = 0; i < tries; i++) {
    const d = await gql(token, q, { p: projectId, e: environmentId, s: serviceId });
    const status = d.deployments.edges[0]?.node?.status || 'PENDING';
    if (status === 'SUCCESS') return status;
    if (['FAILED', 'CRASHED', 'REMOVED'].includes(status)) throw new Error('Deploy ' + status);
    await new Promise((r) => setTimeout(r, waitMs));
  }
  throw new Error('Deploy timeout');
}

// Rollback: deletes the project if provisioning fails mid-way (leaves no debris in the user's account).
async function deleteProject(token, projectId) {
  try { await gql(token, `mutation($i:String!){projectDelete(id:$i)}`, { i: projectId }); } catch { /* best-effort */ }
}

// Full setup of a freshly provisioned n8n instance — VALIDATED E2E (2026-06-17) against real n8n.
// owner-setup → API key (public) → MCP token (aud:mcp-server-api) → community license (register +
// activate via email worker if configured). Endpoints audited from private reference repo.
async function n8nRest(method, path, url, body, cookie) {
  const headers = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${url.replace(/\/$/, '')}/rest${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, j, cookie: setCookie ? setCookie.split(';')[0] : null };
}
// Polls the email worker (Cloudflare) that captured the license key from the n8n email.
async function pollLicenseKey(workerUrl, secret, addr, { tries = 10, waitMs = 15000 } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${workerUrl.replace(/\/$/, '')}/key?addr=${encodeURIComponent(addr)}`, { headers: { 'x-api-key': secret } });
      if (r.ok) { const j = await r.json(); if (j.license_key) return j.license_key; }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, waitMs));
  }
  return null;
}
// License phase status: never report 'done' without confirmed activation.
export function licensePhaseStatus(licenseActivated) {
  return licenseActivated ? 'done' : 'skipped';
}

// Swaps the owner identity to the one chosen by the user. Runs AFTER the license step — registration
// and key capture depend on the alias at the operator's domain.
// Confirmed against n8n 2.33.7 — see docs/research/2026-08-09-n8n-owner-swap-spike.md.
// CRITICAL: n8n ROTATES the n8n-auth cookie on every successful mutation to /me (the JWT carries a
// user-derived claim). Reusing the original cookie in the second call returns 401. `n8nRest` already
// extracts Set-Cookie from the response — just use the cookie returned.
// NEVER throws: the swap happens around minute ~12, after n8n is up, keys minted, and the community
// license already consumed. A throw here would fall into `provision()`'s catch, which deletes the
// project — the user would lose everything because of the last step. Returns which half succeeded so
// the caller can decide which credential to deliver. `error` never contains the password.
// The guarantee also covers NETWORK failure: `n8nRest` does `await fetch(...)` unguarded, and fetch
// THROWS on DNS/ECONNRESET/TLS/socket timeout. Between the last successful n8n call and this swap
// up to 150s of license polling may elapse — a real window for a recycled container or transient fault.
// Therefore the guard lives INSIDE this function, call by call (`call`), not around it: a
// try/catch at the call site would report `emailChanged: false` even with the email ALREADY changed,
// and the caller would hand the user the wrong credential.
async function swapOwnerIdentity(n8nUrl, cookie, { currentPassword, newEmail, newPassword }) {
  const call = async (method, path, body, ck) => {
    try { return await n8nRest(method, path, n8nUrl, body, ck); }
    catch (e) { return { ok: false, status: 0, j: {}, cookie: null, err: e.message }; }
  };
  const fail = (r, what) => `${what} failed: ${r.status ? `HTTP ${r.status}` : `rede (${r.err})`}`;
  const p = await call('PATCH', '/me', { email: newEmail, firstName: 'Admin', lastName: 'Loja', currentPassword }, cookie);
  if (!p.ok) return { emailChanged: false, passwordChanged: false, error: fail(p, 'PATCH /me') };
  // 2xx WITHOUT Set-Cookie means n8n stopped rotating the cookie on each /me mutation — the
  // assumption of this flow has changed. Reusing the old cookie would return 401 on the next call
  // and the error would surface as "password swap failed", hiding the real cause. Fail here, naming the cause.
  if (!p.cookie) return { emailChanged: true, passwordChanged: false, error: 'PATCH /me returned 2xx without Set-Cookie: n8n cookie rotation behaviour changed (no valid cookie for PATCH /me/password)' };
  const s = await call('PATCH', '/me/password', { currentPassword, newPassword }, p.cookie);
  if (!s.ok) return { emailChanged: true, passwordChanged: false, error: fail(s, 'PATCH /me/password') };
  return { emailChanged: true, passwordChanged: true, error: null };
}

// exported for testing: the three swap outcomes (and the fetch throw path) are exercisable
// with `globalThis.fetch` stubbed, without making `n8nRest` injectable or changing the production signature.
export async function setupN8nInstance(n8nUrl, slug = 'loja', opts = {}) {
  const pw = 'A9' + randomBytes(12).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 14) + 'z';
  // email at domain APEX (Email Routing catch-all covers *@domain, not *@sub.domain).
  // random suffix avoids KV collisions between clients with the same name.
  const ownerDomain = opts.ownerDomain || 'equipe-invisivel.app';
  const email = `${slug}-${randomBytes(3).toString('hex')}@${ownerDomain}`;
  const su = await n8nRest('POST', '/owner/setup', n8nUrl, { email, firstName: 'Admin', lastName: 'Loja', password: pw });
  if (!su.ok) throw new Error('owner-setup failed: HTTP ' + su.status);
  const cookie = su.cookie;
  // Public API key (aud: public-api)
  const sc = await n8nRest('GET', '/api-keys/scopes', n8nUrl, null, cookie);
  const ak = await n8nRest('POST', '/api-keys', n8nUrl, { label: 'equipe-invisivel', expiresAt: null, scopes: sc.j.data || sc.j }, cookie);
  const apiKey = ak.j?.data?.rawApiKey || ak.j?.data?.apiKey;
  if (!apiKey) throw new Error('api-key not created: HTTP ' + ak.status);
  // MCP token (aud: mcp-server-api) — distinct from the public API key
  await n8nRest('PATCH', '/mcp/settings', n8nUrl, { mcpAccessEnabled: true }, cookie);
  const mk = await n8nRest('GET', '/mcp/api-key', n8nUrl, null, cookie);
  const mcpToken = mk.j?.data?.apiKey || null;
  // Community license — always register; activate only with email worker (non-fatal)
  let licenseActivated = false;
  try {
    await n8nRest('POST', '/license/enterprise/community-registered', n8nUrl, { email }, cookie);
    if (opts.emailWorkerUrl && opts.emailWorkerSecret) {
      const key = await pollLicenseKey(opts.emailWorkerUrl, opts.emailWorkerSecret, email);
      if (key) licenseActivated = (await n8nRest('POST', '/license/activate', n8nUrl, { activationKey: key }, cookie)).ok;
    }
  } catch { /* license is non-fatal */ }
  // Final identity: if the user chose an email and password, swap them — non-fatal, like the license above.
  // In every outcome the returned credential is one that WORKS; worst case just degrades to the
  // previous behaviour (generated credential, shown once) instead of destroying the project.
  const log = opts.log || (() => {});
  if (opts.ownerEmail && opts.ownerPassword) {
    const swap = await swapOwnerIdentity(n8nUrl, cookie, { currentPassword: pw, newEmail: opts.ownerEmail, newPassword: opts.ownerPassword });
    if (swap.error) log(`  ! owner identity swap incomplete (email=${swap.emailChanged} senha=${swap.passwordChanged}): ${swap.error}`);
    // both halves succeeded → login is the user's email/password; nothing to display or persist.
    if (swap.emailChanged && swap.passwordChanged) return { apiKey, mcpToken, ownerEmail: opts.ownerEmail, ownerPassword: null, licenseActivated };
    // only email changed → login is the user's email with the generated password, delivered show-once.
    if (swap.emailChanged) return { apiKey, mcpToken, ownerEmail: opts.ownerEmail, ownerPassword: pw, licenseActivated };
    // neither half changed → generated credential intact, identical to the paid path.
  }
  return { apiKey, mcpToken, ownerEmail: email, ownerPassword: pw, licenseActivated };
}

// VALIDATED E2E 2026-08-10 (real provisioning run) — Railway-generated domain (xxx.up.railway.app), no Cloudflare.
async function createRailwayDomain(token, projectId, environmentId, serviceId) {
  const d = await gql(token,
    `mutation($i:ServiceDomainCreateInput!){serviceDomainCreate(input:$i){domain}}`,
    { i: { environmentId, serviceId } });
  return d.serviceDomainCreate.domain; // e.g.: client-x-production.up.railway.app
}

async function setN8nEnv(token, projectId, environmentId, serviceId, host) {
  const url = `https://${host}`;
  const variables = {
    N8N_EDITOR_BASE_URL: url, WEBHOOK_URL: url, N8N_HOST: host, N8N_PROTOCOL: 'https',
    N8N_TRUST_PROXY: 'true', GENERIC_TIMEZONE: 'America/Sao_Paulo', N8N_DEFAULT_LOCALE: 'pt-BR',
    N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
    N8N_HIRING_BANNER_ENABLED: 'false', N8N_PERSONALIZATION_ENABLED: 'false',
  };
  // 1 batched mutation → only 1 redeploy (10 separate variableUpsert calls were hitting
  // Railway's "Service deployment rate limit exceeded").
  await gql(token, `mutation($i:VariableCollectionUpsertInput!){variableCollectionUpsert(input:$i)}`,
    { i: { projectId, environmentId, serviceId, variables } });
}

// Waits for n8n to become HTTP-ready after the env-change redeploy. Without this, owner-setup
// gets a 404 from the Railway edge while the container restarts. Requires 2 consecutive 200s, with initial delay.
async function waitForN8n(url, { tries = 48, waitMs = 5000, initialMs = 10000, log = () => {} } = {}) {
  const base = url.replace(/\/$/, '');
  await new Promise((r) => setTimeout(r, initialMs));
  let ok = 0;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.ok) { ok += 1; if (ok >= 2) { log('  ✓ n8n responding'); return true; } } else ok = 0;
    } catch { ok = 0; }
    await new Promise((r) => setTimeout(r, waitMs));
  }
  throw new Error('n8n did not become ready (/healthz) after env redeploy');
}

export async function provision({ token, name, workspaceId, dryRun = false, smokeTested = false, ownerEmail = null, ownerPassword = null, log = console.log, onPhase = () => {} }) {
  if (!name) throw new Error('--name required');
  if (!dryRun && !token) throw new Error('RAILWAY_TOKEN required (via env RAILWAY_TOKEN or stdin)');
  const slug = slugify(name);
  // `name` is free text entered by the user — never written to logs. The slug is a Railway resource
  // name in the user's own account: legitimate diagnostic, no PII.
  log(`▶ Provisioning (slug: ${slug})`);

  if (dryRun) {
    log('  [DRY-RUN] plan (nothing will be executed):');
    log('   1. resolveWorkspace(token)' + (workspaceId ? ` = ${workspaceId} (manual)` : ' (discovered from token)'));
    log(`   2. projectCreate { slug: "${slug}" }`);
    log(`   3. templateDeployV2 { code: "${TEMPLATE_CODE}" }  → n8n + worker + postgres + redis`);
    log('   4. poll primary deploy until SUCCESS (≤12min)');
    log('   5. serviceDomainCreate(primary) → public .up.railway.app URL');
    log('   6. variableUpsert N8N_EDITOR_BASE_URL/WEBHOOK_URL/... + redeploy');
    log('   7. setupN8nInstance() → owner + api-key + mcp-token + community license (register/activate)');
    log('   → returns { n8n_url, n8n_token, n8n_mcp_token }; wire-kit writes to settings.local.json');
    return { dryRun: true, slug };
  }

  // Guard: do not run real mutations until the smoke test against Railway has passed.
  if (!smokeTested) {
    throw new Error('Real run blocked: smoke test pending. Use --dry-run, or --i-confirmed-smoke-tested after validating against a test Railway account.');
  }

  onPhase('infra', 'running');
  const ws = await resolveWorkspace(token, workspaceId);
  const { projectId, environmentId } = await createProject(token, ws, name);
  log(`  ✓ projeto ${projectId}`);
  try {
    await deployTemplate(token, projectId, environmentId);
    // poll until services appear, then poll the primary deploy
    let services = {};
    for (let i = 0; i < 30 && !services.primary; i++) {
      services = await discoverServices(token, projectId);
      if (!services.primary) await new Promise((r) => setTimeout(r, 5000));
    }
    if (!services.primary) throw new Error('Primary service did not appear');
    await pollDeploy(token, projectId, environmentId, services.primary);
    log('  ✓ n8n deploy SUCCESS');
    onPhase('infra', 'done'); onPhase('dominio', 'running');
    const host = await createRailwayDomain(token, projectId, environmentId, services.primary);
    await setN8nEnv(token, projectId, environmentId, services.primary, host);
    log(`  ✓ domain + env: https://${host}`);
    onPhase('dominio', 'done'); onPhase('setup', 'running');
    await waitForN8n(`https://${host}`, { log });
    const n8n = await setupN8nInstance(`https://${host}`, slug, {
      emailWorkerUrl: process.env.LICENSE_WORKER_URL, emailWorkerSecret: process.env.LICENSE_WORKER_SECRET,
      ownerDomain: process.env.N8N_OWNER_EMAIL_DOMAIN, // e.g.: <YOUR-DOMAIN> (same domain as the email-worker)
      ownerEmail, ownerPassword, log,
    });
    // owner email NEVER goes to the log — in the free tier it is the user's real email.
    log(`  ✓ n8n ready: api-key + mcp-token${n8n.licenseActivated ? ' + license' : ''}`);
    onPhase('setup', 'done');
    onPhase('licenca', 'running');
    onPhase('licenca', licensePhaseStatus(n8n.licenseActivated));
    return {
      slug, projectId, environmentId, services,
      n8n_url: `https://${host}`,
      n8n_token: n8n.apiKey,            // → N8N_TOKEN (n8n-api, public REST) via wire-kit
      n8n_mcp_token: n8n.mcpToken,      // → N8N_MCP_TOKEN (n8n-native, /mcp-server/http)
      n8n_owner: { email: n8n.ownerEmail, password: n8n.ownerPassword }, // user accesses the UI
    };
  } catch (err) {
    log(`  ✗ failed (${err.message}) — rollback: removing project ${projectId}`);
    await deleteProject(token, projectId);
    throw err;
  }
}

// probe — READ-ONLY smoke check (creates nothing): validates auth + workspace + template.
export async function probe({ token, log = console.log }) {
  if (!token) throw new Error('RAILWAY_TOKEN required');
  log('→ probe read-only (creates nothing)');
  const ws = await resolveWorkspace(token); // throws a clear error if not an Account token
  log(`  ✓ auth OK — workspace discovered: ${ws}`);
  const tpl = await gql(token, `query($c:String!){template(code:$c){serializedConfig}}`, { c: TEMPLATE_CODE });
  const templateOk = !!tpl?.template?.serializedConfig;
  log(`  ${templateOk ? '✓' : '✗'} template ${TEMPLATE_CODE}: ${templateOk ? 'OK' : 'NOT FOUND'}`);
  if (ws && templateOk) log('  → all clear: create-path can run (without --probe, with --i-confirmed-smoke-tested)');
  return { workspace: ws, templateOk };
}

// ---- CLI ----
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const dryRun = args.includes('--dry-run');
  // token NEVER via argv: env RAILWAY_TOKEN, or stdin (pipe). dry-run does not need it.
  const readStdin = async () => {
    if (process.stdin.isTTY) return '';
    let d = ''; for await (const c of process.stdin) d += c; return d.trim();
  };
  const token = process.env.RAILWAY_TOKEN || (dryRun ? '' : await readStdin());
  if (args.includes('--probe')) {
    probe({ token }).then((r) => console.log('\nOK:', JSON.stringify(r)))
      .catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
  } else
  provision({
    token,
    name: get('--name'),
    workspaceId: get('--workspace-id'),
    dryRun,
    smokeTested: args.includes('--i-confirmed-smoke-tested') || process.env.SMOKE_TESTED === '1',
  }).then((r) => {
    const safe = { ...r }; delete safe.n8n_token; // never print secrets
    console.log('\nOK:', JSON.stringify(safe, null, 2));
  }).catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
}
