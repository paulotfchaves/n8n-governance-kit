// railway-provision.mjs — provisiona n8n (queue: n8n + worker + postgres + redis) na conta
// Railway DO LEIGO, a partir do token dele. Adaptado de repo privado de referência (prova em produção),
// generalizado: workspace descoberto do token (não hardcoded), domínio Railway gerado (sem Cloudflare),
// sem Z-API/Nuvemshop.
//
// Uso (token NUNCA via argv — fica em ps/history; lê de env ou stdin):
//   RAILWAY_TOKEN=xxx node railway-provision.mjs --name "Cliente X" [--workspace-id <id>] [--dry-run]
//   echo "$RAILWAY_TOKEN" | node railway-provision.mjs --name "Cliente X"     # via stdin
//   (em produção, o worker chama a função provision({token,...}) in-process — argv nunca envolvido)
//
// VALIDADO E2E (2026-06-17) contra Railway real: create-path completo (projectCreate→templateDeployV2
// →poll→serviceDomainCreate→setN8nEnv), workspace discovery (me.workspaces{id name}), mintN8nApiKey.
// Requisito: ACCOUNT token (project token NÃO acessa me{}). Run real exige --i-confirmed-smoke-tested.

import { randomBytes } from 'node:crypto';

const GQL = 'https://backboard.railway.com/graphql/v2';
const TEMPLATE_CODE = 'n8n-with-workers';
const TEMPLATE_ID = 'f5053e64-b965-4cb5-bba6-cd4b49c6b04c'; // VALIDADO E2E 2026-08-10 (provisionamento real)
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

// Schema CONFIRMADO por introspecção (2026-06-16): me.workspaces é [Workspace]{id name} — sem edges/node.
// "Not Authorized" em me{} = token NÃO é Account Token (project token não acessa me) → exigir Account Token.
async function resolveWorkspace(token, override) {
  if (override) return override;
  let d;
  try {
    d = await gql(token, `query{me{workspaces{id name}}}`);
  } catch (e) {
    if (/Not Authorized/i.test(e.message)) {
      throw new Error('Token recusado: use um ACCOUNT token (railway.com/account/tokens), não um project token.');
    }
    throw e;
  }
  const ws = d?.me?.workspaces || [];
  if (ws.length === 0) throw new Error('Token sem workspace acessível — gere um Account Token em railway.com/account/tokens.');
  return ws[0].id; // 1 workspace = usa ele; múltiplos = passe --workspace-id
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

// Rollback: remove o projeto se o provisionamento falhar no meio (não deixa lixo na conta do leigo).
async function deleteProject(token, projectId) {
  try { await gql(token, `mutation($i:String!){projectDelete(id:$i)}`, { i: projectId }); } catch { /* best-effort */ }
}

// setup completo do n8n recém-provisionado — VALIDADO E2E (2026-06-17) contra n8n real.
// owner-setup → API key (público) → MCP token (aud:mcp-server-api) → license community (registro +
// ativação via email worker se configurado). Endpoints auditados do repo privado de referência.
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
// Poll do email worker (Cloudflare) que capturou a license key do email da n8n.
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
// status da fase licenca: nunca reportar 'done' sem ativação confirmada.
export function licensePhaseStatus(licenseActivated) {
  return licenseActivated ? 'done' : 'skipped';
}

// Troca a identidade do owner para o que o usuário escolheu. Roda DEPOIS da licença — o registro
// e a captura da chave dependem do alias no domínio do operador.
// Confirmado contra n8n 2.33.7 — ver docs/research/2026-08-09-n8n-owner-swap-spike.md.
// CRÍTICO: o n8n ROTACIONA o cookie n8n-auth a cada mutação bem-sucedida em /me (o JWT carrega um
// claim derivado do usuário). Reusar o cookie original na segunda chamada devolve 401. `n8nRest` já
// extrai o Set-Cookie da resposta — basta usar o cookie devolvido.
// NUNCA lança: a troca acontece no minuto ~12, depois do n8n no ar, das chaves mintadas e da licença
// community já consumida. Um throw aqui cairia no catch de `provision()`, que deleta o projeto — o
// usuário perderia tudo por causa do último passo. Devolve qual metade passou para o chamador escolher
// que credencial entregar. `error` nunca contém a senha.
// A garantia vale também para falha de REDE: `n8nRest` faz `await fetch(...)` sem guarda, e fetch LANÇA
// em DNS/ECONNRESET/TLS/timeout de socket. Entre a última chamada bem-sucedida ao n8n e esta troca
// passam até 150s de poll de licença — janela real para um container reciclado ou uma falha transitória.
// Por isso o guard fica DENTRO desta função, chamada a chamada (`call`), e não em volta dela: um
// try/catch no call site reportaria `emailChanged: false` mesmo com o e-mail JÁ trocado, e o chamador
// entregaria ao usuário a credencial errada.
async function swapOwnerIdentity(n8nUrl, cookie, { currentPassword, newEmail, newPassword }) {
  const call = async (method, path, body, ck) => {
    try { return await n8nRest(method, path, n8nUrl, body, ck); }
    catch (e) { return { ok: false, status: 0, j: {}, cookie: null, err: e.message }; }
  };
  const fail = (r, what) => `${what} falhou: ${r.status ? `HTTP ${r.status}` : `rede (${r.err})`}`;
  const p = await call('PATCH', '/me', { email: newEmail, firstName: 'Admin', lastName: 'Loja', currentPassword }, cookie);
  if (!p.ok) return { emailChanged: false, passwordChanged: false, error: fail(p, 'PATCH /me') };
  // 2xx SEM Set-Cookie significa que o n8n parou de rotacionar o cookie a cada mutação em /me — a
  // premissa deste fluxo mudou. Reusar o cookie antigo daria 401 na chamada seguinte e o erro sairia
  // como "troca de senha falhou", escondendo a causa real. Falha aqui, nomeando a causa.
  if (!p.cookie) return { emailChanged: true, passwordChanged: false, error: 'PATCH /me devolveu 2xx sem Set-Cookie: a rotação de cookie do n8n mudou (nenhum cookie válido para PATCH /me/password)' };
  const s = await call('PATCH', '/me/password', { currentPassword, newPassword }, p.cookie);
  if (!s.ok) return { emailChanged: true, passwordChanged: false, error: fail(s, 'PATCH /me/password') };
  return { emailChanged: true, passwordChanged: true, error: null };
}

// exportada para teste: os três desfechos da troca (e o caminho de throw do fetch) são exercitáveis
// com `globalThis.fetch` stubado, sem tornar `n8nRest` injetável nem mudar assinatura de produção.
export async function setupN8nInstance(n8nUrl, slug = 'loja', opts = {}) {
  const pw = 'A9' + randomBytes(12).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 14) + 'z';
  // email no APEX do domínio (o catch-all do Email Routing pega *@dominio, não *@sub.dominio).
  // sufixo aleatório evita colisão de KV entre clientes de mesmo nome.
  const ownerDomain = opts.ownerDomain || 'equipe-invisivel.app';
  const email = `${slug}-${randomBytes(3).toString('hex')}@${ownerDomain}`;
  const su = await n8nRest('POST', '/owner/setup', n8nUrl, { email, firstName: 'Admin', lastName: 'Loja', password: pw });
  if (!su.ok) throw new Error('owner-setup falhou: HTTP ' + su.status);
  const cookie = su.cookie;
  // API key pública (aud: public-api)
  const sc = await n8nRest('GET', '/api-keys/scopes', n8nUrl, null, cookie);
  const ak = await n8nRest('POST', '/api-keys', n8nUrl, { label: 'equipe-invisivel', expiresAt: null, scopes: sc.j.data || sc.j }, cookie);
  const apiKey = ak.j?.data?.rawApiKey || ak.j?.data?.apiKey;
  if (!apiKey) throw new Error('api-key não criada: HTTP ' + ak.status);
  // MCP token (aud: mcp-server-api) — distinto da API key pública
  await n8nRest('PATCH', '/mcp/settings', n8nUrl, { mcpAccessEnabled: true }, cookie);
  const mk = await n8nRest('GET', '/mcp/api-key', n8nUrl, null, cookie);
  const mcpToken = mk.j?.data?.apiKey || null;
  // License community — registro sempre; ativação só com email worker (non-fatal)
  let licenseActivated = false;
  try {
    await n8nRest('POST', '/license/enterprise/community-registered', n8nUrl, { email }, cookie);
    if (opts.emailWorkerUrl && opts.emailWorkerSecret) {
      const key = await pollLicenseKey(opts.emailWorkerUrl, opts.emailWorkerSecret, email);
      if (key) licenseActivated = (await n8nRest('POST', '/license/activate', n8nUrl, { activationKey: key }, cookie)).ok;
    }
  } catch { /* licença é non-fatal */ }
  // Identidade final: se o usuário escolheu e-mail e senha, troca — non-fatal, como a licença acima.
  // Em qualquer desfecho o retorno é um login que FUNCIONA; o pior caso apenas degrada para o
  // comportamento antigo (credencial gerada, exibida uma vez) em vez de destruir o projeto.
  const log = opts.log || (() => {});
  if (opts.ownerEmail && opts.ownerPassword) {
    const swap = await swapOwnerIdentity(n8nUrl, cookie, { currentPassword: pw, newEmail: opts.ownerEmail, newPassword: opts.ownerPassword });
    if (swap.error) log(`  ! troca de identidade do owner incompleta (email=${swap.emailChanged} senha=${swap.passwordChanged}): ${swap.error}`);
    // as duas metades passaram → login é o e-mail/senha do usuário; nada a exibir nem a persistir.
    if (swap.emailChanged && swap.passwordChanged) return { apiKey, mcpToken, ownerEmail: opts.ownerEmail, ownerPassword: null, licenseActivated };
    // só o e-mail mudou → login é o e-mail do usuário com a senha gerada, entregue show-once.
    if (swap.emailChanged) return { apiKey, mcpToken, ownerEmail: opts.ownerEmail, ownerPassword: pw, licenseActivated };
    // nenhuma metade mudou → credencial gerada intacta, idêntica ao caminho pago.
  }
  return { apiKey, mcpToken, ownerEmail: email, ownerPassword: pw, licenseActivated };
}

// VALIDADO E2E 2026-08-10 (provisionamento real) — domínio gerado pela Railway (xxx.up.railway.app), sem Cloudflare.
async function createRailwayDomain(token, projectId, environmentId, serviceId) {
  const d = await gql(token,
    `mutation($i:ServiceDomainCreateInput!){serviceDomainCreate(input:$i){domain}}`,
    { i: { environmentId, serviceId } });
  return d.serviceDomainCreate.domain; // ex: cliente-x-production.up.railway.app
}

async function setN8nEnv(token, projectId, environmentId, serviceId, host) {
  const url = `https://${host}`;
  const variables = {
    N8N_EDITOR_BASE_URL: url, WEBHOOK_URL: url, N8N_HOST: host, N8N_PROTOCOL: 'https',
    N8N_TRUST_PROXY: 'true', GENERIC_TIMEZONE: 'America/Sao_Paulo', N8N_DEFAULT_LOCALE: 'pt-BR',
    N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
    N8N_HIRING_BANNER_ENABLED: 'false', N8N_PERSONALIZATION_ENABLED: 'false',
  };
  // 1 mutation em batch → 1 redeploy só (10 variableUpsert separados estouravam o
  // "Service deployment rate limit exceeded" do Railway).
  await gql(token, `mutation($i:VariableCollectionUpsertInput!){variableCollectionUpsert(input:$i)}`,
    { i: { projectId, environmentId, serviceId, variables } });
}

// Espera o n8n ficar HTTP-pronto apos o redeploy do env-change. Sem isso, owner-setup pega 404 do
// edge da Railway enquanto o container reinicia. Exige 2 respostas 200 seguidas, com delay inicial.
async function waitForN8n(url, { tries = 48, waitMs = 5000, initialMs = 10000, log = () => {} } = {}) {
  const base = url.replace(/\/$/, '');
  await new Promise((r) => setTimeout(r, initialMs));
  let ok = 0;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.ok) { ok += 1; if (ok >= 2) { log('  ✓ n8n respondendo'); return true; } } else ok = 0;
    } catch { ok = 0; }
    await new Promise((r) => setTimeout(r, waitMs));
  }
  throw new Error('n8n nao ficou pronto (/healthz) apos o redeploy de env');
}

export async function provision({ token, name, workspaceId, dryRun = false, smokeTested = false, ownerEmail = null, ownerPassword = null, log = console.log, onPhase = () => {} }) {
  if (!name) throw new Error('--name obrigatório');
  if (!dryRun && !token) throw new Error('RAILWAY_TOKEN obrigatório (via env RAILWAY_TOKEN ou stdin)');
  const slug = slugify(name);
  // `name` é texto livre digitado pelo usuário — nunca vai ao log. O slug é nome de recurso Railway
  // na conta do próprio usuário: diagnóstico legítimo, sem PII.
  log(`▶ Provisionando (slug: ${slug})`);

  if (dryRun) {
    log('  [DRY-RUN] plano (nada será executado):');
    log('   1. resolveWorkspace(token)' + (workspaceId ? ` = ${workspaceId} (manual)` : ' (descobre do token)'));
    log(`   2. projectCreate { slug: "${slug}" }`);
    log(`   3. templateDeployV2 { code: "${TEMPLATE_CODE}" }  → n8n + worker + postgres + redis`);
    log('   4. poll deploy do primary até SUCCESS (≤12min)');
    log('   5. serviceDomainCreate(primary) → URL pública .up.railway.app');
    log('   6. variableUpsert N8N_EDITOR_BASE_URL/WEBHOOK_URL/... + redeploy');
    log('   7. setupN8nInstance() → owner + api-key + mcp-token + license community (registra/ativa)');
    log('   → retorna { n8n_url, n8n_token, n8n_mcp_token }; wire-kit grava em settings.local.json');
    return { dryRun: true, slug };
  }

  // Guard: não roda mutations reais até o smoke test contra a Railway ter passado.
  if (!smokeTested) {
    throw new Error('Run real bloqueado: smoke test pendente. Use --dry-run, ou --i-confirmed-smoke-tested após validar contra uma conta Railway de teste.');
  }

  onPhase('infra', 'running');
  const ws = await resolveWorkspace(token, workspaceId);
  const { projectId, environmentId } = await createProject(token, ws, name);
  log(`  ✓ projeto ${projectId}`);
  try {
    await deployTemplate(token, projectId, environmentId);
    // poll até os serviços aparecerem, depois o deploy do primary
    let services = {};
    for (let i = 0; i < 30 && !services.primary; i++) {
      services = await discoverServices(token, projectId);
      if (!services.primary) await new Promise((r) => setTimeout(r, 5000));
    }
    if (!services.primary) throw new Error('Serviço primary não apareceu');
    await pollDeploy(token, projectId, environmentId, services.primary);
    log('  ✓ n8n deploy SUCCESS');
    onPhase('infra', 'done'); onPhase('dominio', 'running');
    const host = await createRailwayDomain(token, projectId, environmentId, services.primary);
    await setN8nEnv(token, projectId, environmentId, services.primary, host);
    log(`  ✓ domínio + env: https://${host}`);
    onPhase('dominio', 'done'); onPhase('setup', 'running');
    await waitForN8n(`https://${host}`, { log });
    const n8n = await setupN8nInstance(`https://${host}`, slug, {
      emailWorkerUrl: process.env.LICENSE_WORKER_URL, emailWorkerSecret: process.env.LICENSE_WORKER_SECRET,
      ownerDomain: process.env.N8N_OWNER_EMAIL_DOMAIN, // ex: <SEU-DOMINIO> (mesmo domínio do email-worker)
      ownerEmail, ownerPassword, log,
    });
    // owner e-mail NUNCA vai ao log — no modo grátis é o e-mail real do usuário.
    log(`  ✓ n8n pronto: api-key + mcp-token${n8n.licenseActivated ? ' + license' : ''}`);
    onPhase('setup', 'done');
    onPhase('licenca', 'running');
    onPhase('licenca', licensePhaseStatus(n8n.licenseActivated));
    return {
      slug, projectId, environmentId, services,
      n8n_url: `https://${host}`,
      n8n_token: n8n.apiKey,            // → N8N_TOKEN (n8n-api, REST público) via wire-kit
      n8n_mcp_token: n8n.mcpToken,      // → N8N_MCP_TOKEN (n8n-native, /mcp-server/http)
      n8n_owner: { email: n8n.ownerEmail, password: n8n.ownerPassword }, // leigo acessa a UI
    };
  } catch (err) {
    log(`  ✗ falhou (${err.message}) — rollback: removendo projeto ${projectId}`);
    await deleteProject(token, projectId);
    throw err;
  }
}

// probe — smoke READ-ONLY (não cria nada): valida auth + workspace + template.
export async function probe({ token, log = console.log }) {
  if (!token) throw new Error('RAILWAY_TOKEN obrigatório');
  log('→ probe read-only (não cria nada)');
  const ws = await resolveWorkspace(token); // lança erro claro se não for Account token
  log(`  ✓ auth OK — workspace descoberto: ${ws}`);
  const tpl = await gql(token, `query($c:String!){template(code:$c){serializedConfig}}`, { c: TEMPLATE_CODE });
  const templateOk = !!tpl?.template?.serializedConfig;
  log(`  ${templateOk ? '✓' : '✗'} template ${TEMPLATE_CODE}: ${templateOk ? 'OK' : 'NÃO ENCONTRADO'}`);
  if (ws && templateOk) log('  → tudo pronto: o create-path pode rodar (sem --probe, com --i-confirmed-smoke-tested)');
  return { workspace: ws, templateOk };
}

// ---- CLI ----
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const dryRun = args.includes('--dry-run');
  // token NUNCA via argv: env RAILWAY_TOKEN, ou stdin (pipe). dry-run não precisa.
  const readStdin = async () => {
    if (process.stdin.isTTY) return '';
    let d = ''; for await (const c of process.stdin) d += c; return d.trim();
  };
  const token = process.env.RAILWAY_TOKEN || (dryRun ? '' : await readStdin());
  if (args.includes('--probe')) {
    probe({ token }).then((r) => console.log('\nOK:', JSON.stringify(r)))
      .catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
  } else
  provision({
    token,
    name: get('--name'),
    workspaceId: get('--workspace-id'),
    dryRun,
    smokeTested: args.includes('--i-confirmed-smoke-tested') || process.env.SMOKE_TESTED === '1',
  }).then((r) => {
    const safe = { ...r }; delete safe.n8n_token; // nunca imprime segredo
    console.log('\nOK:', JSON.stringify(safe, null, 2));
  }).catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
}
