// import-template.mjs — imports a template (sanitized workflows with placeholders) into an n8n instance.
// PLACEHOLDER model: JSONs use {{CRED:slug}}, {{WF:slug}}, {{ZAPI_*}}, {{STORE_*}}, etc.
// The resolver is PURE and self-testable (--self-test). Real import is [VERIFY] (requires n8n).
//
// Usage:
//   node import-template.mjs --dir isaque-v1 --dry-run        # lists placeholders + required config
//   node import-template.mjs --dir isaque-v1 --self-test      # validates the resolver
//   N8N_URL=.. N8N_TOKEN=.. node import-template.mjs --dir isaque-v1 --i-confirmed-smoke-tested

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

// ── PURE CORE (testable without n8n) ────────────────────────────────────────
// Resolves {{KEY}} using a flat map. Placeholder absent from map is kept (and reported).
export function resolvePlaceholders(text, map) {
  return text.replace(/\{\{([A-Za-z0-9_:.\-]+)\}\}/g, (m, key) => (key in map ? String(map[key]) : m));
}
export function findPlaceholders(text) {
  return [...new Set([...text.matchAll(/\{\{([A-Za-z0-9_:.\-]+)\}\}/g)].map((x) => x[1]))];
}
// Classifies placeholders: cred (CRED:), wf (WF:), test (WF:_test_inert), config (rest).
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

// ── n8n API — MECHANICALLY VALIDATED E2E IMPORT (2026-06-17: 6 creds + 18 workflows + 2-pass) ──
async function n8n(method, path, token, url, body) {
  const res = await fetch(`${url.replace(/\/$/, '')}/api/v1${path}`, {
    method, headers: { 'X-N8N-API-KEY': token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`n8n ${method} ${path} → ${res.status} ${JSON.stringify(j).slice(0, 160)}`);
  return j;
}

// Resolved public API schemas (conditional allOf — required discriminators).
// Connection values (postgres/redis) come from provisioning; keys (openai/zapi/nuvemshop) from onboarding.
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

// Real import: create 6 creds → pass-1 (resolve CRED+config, import, map WF) → pass-2 (resolve WF, PUT).
async function realImport({ dir, url, token, config = {}, log = console.log }) {
  const credMap = {};
  for (const [slug, type] of CREDS) {
    const r = await n8n('POST', '/credentials', token, url, { name: slug, type, data: credData(slug, type, config) });
    credMap['CRED:' + slug] = r.id || r.data?.id;
  }
  log(`  ✓ ${CREDS.length} credentials`);
  const files = listWorkflowFiles(dir);
  const wfMap = {}, imported = [];
  for (const f of files) {
    const wf = JSON.parse(resolvePlaceholders(readFileSync(join(HERE, dir, 'workflows', f), 'utf8'), { ...credMap, ...config }));
    const r = await n8n('POST', '/workflows', token, url, wfPayload(wf));
    wfMap['WF:' + f.replace('.json', '')] = r.id || r.data?.id;
    imported.push({ f, id: r.id || r.data?.id });
  }
  log(`  ✓ ${imported.length} workflows imported (pass-1)`);
  for (const { f, id } of imported) {
    const wf = JSON.parse(resolvePlaceholders(readFileSync(join(HERE, dir, 'workflows', f), 'utf8'), { ...credMap, ...config, ...wfMap }));
    await n8n('PUT', `/workflows/${id}`, token, url, wfPayload(wf));
  }
  log(`  ✓ refs resolved (pass-2)`);
  return { credentials: CREDS.length, workflows: imported.length };
}

function listWorkflowFiles(dir) {
  const wdir = join(HERE, dir, 'workflows');
  return existsSync(wdir) ? readdirSync(wdir).filter((f) => f.endsWith('.json')) : [];
}

async function run({ dir, dryRun, smokeTested, url, token, config = {} }) {
  const files = listWorkflowFiles(dir);
  if (files.length === 0) throw new Error(`No workflows in ${dir}/workflows/`);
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
  console.log(`  per-tenant config to provide: ${[...allConfig].sort().join(', ')}`);

  if (dryRun) {
    console.log('  [DRY-RUN] plan: create creds → resolve {{CRED}}+config → import → resolve {{WF}} (2nd pass) → activate → smoke');
    return { dryRun: true, workflows: files.length, configNeeded: [...allConfig].sort() };
  }
  if (!smokeTested) throw new Error('Real run blocked: smoke test pending (--i-confirmed-smoke-tested).');
  if (!url || !token) throw new Error('N8N_URL and N8N_TOKEN are required for real import.');
  console.log('▶ real import:');
  return realImport({ dir, url, token, config });
  // NOTE: activate + post-install (webhook/tags/errorWorkflow) are handled by @n8n-ops (see INSTALL.md).
}

// ── resolver self-test ──────────────────────────────────────────────────────
function selfTest() {
  let fails = 0;
  const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };
  const map = { 'CRED:postgres-loja': 'C1', 'WF:orch': 'W9', ZAPI_TOKEN: 'tok', NUVEMSHOP_STORE_ID: '999' };
  t('resolve CRED', resolvePlaceholders('x {{CRED:postgres-loja}} y', map) === 'x C1 y');
  t('resolve config', resolvePlaceholders('t={{ZAPI_TOKEN}} s={{NUVEMSHOP_STORE_ID}}', map) === 't=tok s=999');
  t('resolve WF', resolvePlaceholders('call {{WF:orch}}', map) === 'call W9');
  t('missing placeholder is kept', resolvePlaceholders('{{WF:unknown}}', map) === '{{WF:unknown}}');
  const c = classify(findPlaceholders('{{CRED:a}} {{WF:b}} {{WF:_test_inert}} {{STORE_CEP}}'));
  t('classify cred', c.cred.length === 1 && c.cred[0] === 'CRED:a');
  t('classify wf', c.wf.length === 1 && c.wf[0] === 'WF:b');
  t('classify test-inert', c.test.length === 1);
  t('classify config', c.config.length === 1 && c.config[0] === 'STORE_CEP');
  console.log(fails === 0 ? '\n🎉 resolver OK' : `\n💥 ${fails} failure(s)`);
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
  }).then((r) => console.log('OK:', JSON.stringify(r))).catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
}
