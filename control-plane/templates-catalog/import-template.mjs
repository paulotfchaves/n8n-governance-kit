// import-template.mjs — importa um template (workflows sanitizados c/ placeholders) num n8n.
// Modelo de PLACEHOLDERS: os JSONs usam {{CRED:slug}}, {{WF:slug}}, {{ZAPI_*}}, {{STORE_*}}, etc.
// O resolvedor é PURO e auto-testável (--self-test). A importação real é [VERIFY] (precisa de n8n).
//
// Uso:
//   node import-template.mjs --dir isaque-v1 --dry-run        # lista placeholders + config necessária
//   node import-template.mjs --dir isaque-v1 --self-test      # valida o resolvedor
//   N8N_URL=.. N8N_TOKEN=.. node import-template.mjs --dir isaque-v1 --i-confirmed-smoke-tested

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

// ── NÚCLEO PURO (testável sem n8n) ──────────────────────────────────────────
// Resolve {{KEY}} usando um mapa plano. Placeholder ausente do mapa é mantido (e reportado).
export function resolvePlaceholders(text, map) {
  return text.replace(/\{\{([A-Za-z0-9_:.\-]+)\}\}/g, (m, key) => (key in map ? String(map[key]) : m));
}
export function findPlaceholders(text) {
  return [...new Set([...text.matchAll(/\{\{([A-Za-z0-9_:.\-]+)\}\}/g)].map((x) => x[1]))];
}
// Classifica placeholders: cred (CRED:), wf (WF:), test (WF:_test_inert), config (resto).
export function classify(phs) {
  const out = { cred: [], wf: [], test: [], config: [] };
  for (const p of phs) {
    if (p === 'WF:_test_inert') out.test.push(p);
    else if (p.startsWith('CRED:')) out.cred.push(p);
    else if (p.startsWith('WF:')) out.wf.push(p);
    else out.config.push(p);
  }
  return out;
}

// ── API n8n — import MECÂNICO VALIDADO E2E (2026-06-17: 6 creds + 18 workflows + 2-pass) ──
async function n8n(method, path, token, url, body) {
  const res = await fetch(`${url.replace(/\/$/, '')}/api/v1${path}`, {
    method, headers: { 'X-N8N-API-KEY': token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`n8n ${method} ${path} → ${res.status} ${JSON.stringify(j).slice(0, 160)}`);
  return j;
}

// Schemas do public API resolvidos (allOf condicionais — discriminadores obrigatórios).
// Valores de conexão (postgres/redis) vêm do provisionamento; chaves (openai/zapi/nuvemshop) do onboarding.
function credData(slug, type, cfg = {}) {
  if (type === 'postgres') return { host: cfg.PG_HOST || 'localhost', database: cfg.PG_DB || 'n8n', user: cfg.PG_USER || 'n8n', password: cfg.PG_PASS || '', port: +(cfg.PG_PORT || 5432), allowUnauthorizedCerts: false, ssl: 'disable', sshTunnel: false };
  if (type === 'redis') return { host: cfg.REDIS_HOST || 'localhost', port: +(cfg.REDIS_PORT || 6379), ssl: false };
  if (type === 'openAiApi') return { apiKey: cfg.OPENAI_KEY || 'sk-dummy', header: false, allowedHttpRequestDomains: 'all' };
  if (type === 'httpHeaderAuth') {
    const isZapi = slug.includes('zapi');
    return { name: isZapi ? 'Client-Token' : 'Authentication', value: (isZapi ? cfg.ZAPI_CLIENT_TOKEN : cfg.NUVEMSHOP_TOKEN) || 'dummy', useCustomAuth: false, allowedHttpRequestDomains: 'all' };
  }
  return {};
}
const CREDS = [
  ['postgres-loja', 'postgres'], ['redis-loja', 'redis'], ['openai-loja', 'openAiApi'],
  ['openai-inbound-loja', 'openAiApi'], ['zapi-loja', 'httpHeaderAuth'], ['nuvemshop-loja', 'httpHeaderAuth'],
];
const cleanSettings = (s = {}) => {
  const allow = ['executionOrder', 'saveManualExecutions', 'saveDataErrorExecution', 'saveDataSuccessExecution', 'saveExecutionProgress', 'timezone', 'executionTimeout', 'callerPolicy'];
  const o = {}; for (const k of allow) if (s[k] !== undefined) o[k] = s[k];
  o.executionOrder = o.executionOrder || 'v1'; return o;
};
const wfPayload = (wf) => ({ name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: cleanSettings(wf.settings) });

// Import real: cria 6 creds → pass-1 (resolve CRED+config, importa, mapeia WF) → pass-2 (resolve WF, PUT).
async function realImport({ dir, url, token, config = {}, log = console.log }) {
  const credMap = {};
  for (const [slug, type] of CREDS) {
    const r = await n8n('POST', '/credentials', token, url, { name: slug, type, data: credData(slug, type, config) });
    credMap['CRED:' + slug] = r.id || r.data?.id;
  }
  log(`  ✓ ${CREDS.length} credenciais`);
  const files = listWorkflowFiles(dir);
  const wfMap = {}, imported = [];
  for (const f of files) {
    const wf = JSON.parse(resolvePlaceholders(readFileSync(join(HERE, dir, 'workflows', f), 'utf8'), { ...credMap, ...config }));
    const r = await n8n('POST', '/workflows', token, url, wfPayload(wf));
    wfMap['WF:' + f.replace('.json', '')] = r.id || r.data?.id;
    imported.push({ f, id: r.id || r.data?.id });
  }
  log(`  ✓ ${imported.length} workflows importados (pass-1)`);
  for (const { f, id } of imported) {
    const wf = JSON.parse(resolvePlaceholders(readFileSync(join(HERE, dir, 'workflows', f), 'utf8'), { ...credMap, ...config, ...wfMap }));
    await n8n('PUT', `/workflows/${id}`, token, url, wfPayload(wf));
  }
  log(`  ✓ refs resolvidas (pass-2)`);
  return { credentials: CREDS.length, workflows: imported.length };
}

function listWorkflowFiles(dir) {
  const wdir = join(HERE, dir, 'workflows');
  return existsSync(wdir) ? readdirSync(wdir).filter((f) => f.endsWith('.json')) : [];
}

async function run({ dir, dryRun, smokeTested, url, token, config = {} }) {
  const files = listWorkflowFiles(dir);
  if (files.length === 0) throw new Error(`Sem workflows em ${dir}/workflows/`);
  const allConfig = new Set();
  let credCount = 0, wfCount = 0, testCount = 0;
  for (const f of files) {
    const txt = readFileSync(join(HERE, dir, 'workflows', f), 'utf8');
    const c = classify(findPlaceholders(txt));
    credCount += c.cred.length; wfCount += c.wf.length; testCount += c.test.length;
    c.config.forEach((k) => allConfig.add(k));
  }
  console.log(`▶ Template ${dir}: ${files.length} workflows`);
  console.log(`  placeholders: ${credCount} cred-ref · ${wfCount} wf-ref · ${testCount} test-inert`);
  console.log(`  config por-tenant a fornecer: ${[...allConfig].sort().join(', ')}`);

  if (dryRun) {
    console.log('  [DRY-RUN] plano: criar creds → resolver {{CRED}}+config → importar → resolver {{WF}} (2º passo) → ativar → smoke');
    return { dryRun: true, workflows: files.length, configNeeded: [...allConfig].sort() };
  }
  if (!smokeTested) throw new Error('Run real bloqueado: smoke pendente (--i-confirmed-smoke-tested).');
  if (!url || !token) throw new Error('N8N_URL e N8N_TOKEN obrigatórios para import real.');
  console.log('▶ import real:');
  return realImport({ dir, url, token, config });
  // NOTA: activate + post-install (webhook/tags/errorWorkflow) ficam a cargo do @n8n-ops (ver INSTALL.md).
}

// ── self-test do resolvedor ─────────────────────────────────────────────────
function selfTest() {
  let fails = 0;
  const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };
  const map = { 'CRED:postgres-loja': 'C1', 'WF:orch': 'W9', ZAPI_TOKEN: 'tok', NUVEMSHOP_STORE_ID: '999' };
  t('resolve CRED', resolvePlaceholders('x {{CRED:postgres-loja}} y', map) === 'x C1 y');
  t('resolve config', resolvePlaceholders('t={{ZAPI_TOKEN}} s={{NUVEMSHOP_STORE_ID}}', map) === 't=tok s=999');
  t('resolve WF', resolvePlaceholders('call {{WF:orch}}', map) === 'call W9');
  t('placeholder ausente é mantido', resolvePlaceholders('{{WF:unknown}}', map) === '{{WF:unknown}}');
  const c = classify(findPlaceholders('{{CRED:a}} {{WF:b}} {{WF:_test_inert}} {{STORE_CEP}}'));
  t('classify cred', c.cred.length === 1 && c.cred[0] === 'CRED:a');
  t('classify wf', c.wf.length === 1 && c.wf[0] === 'WF:b');
  t('classify test-inert', c.test.length === 1);
  t('classify config', c.config.length === 1 && c.config[0] === 'STORE_CEP');
  console.log(fails === 0 ? '\n🎉 resolvedor OK' : `\n💥 ${fails} falha(s)`);
  process.exit(fails === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes('--self-test')) selfTest();
  run({
    dir: get('--dir') || 'isaque-v1', dryRun: args.includes('--dry-run'),
    smokeTested: args.includes('--i-confirmed-smoke-tested'),
    url: process.env.N8N_URL, token: process.env.N8N_TOKEN, config: {},
  }).then((r) => console.log('OK:', JSON.stringify(r))).catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
}
