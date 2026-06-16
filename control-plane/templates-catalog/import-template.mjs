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

// ── API n8n ([VERIFY] — exige n8n real) ─────────────────────────────────────
async function n8n(method, path, token, url, body) {
  const res = await fetch(`${url.replace(/\/$/, '')}/api/v1${path}`, {
    method, headers: { 'X-N8N-API-KEY': token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`n8n ${method} ${path} → ${res.status}`);
  return res.json();
}

function listWorkflowFiles(dir) {
  const wdir = join(HERE, dir, 'workflows');
  return existsSync(wdir) ? readdirSync(wdir).filter((f) => f.endsWith('.json')) : [];
}

async function run({ dir, dryRun, smokeTested }) {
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
  // [VERIFY] fluxo real: createCredentials → pass1 (resolve CRED+config, import, map WF:slug→newId)
  //          → pass2 (resolve WF: + remove nós {{WF:_test_inert}}) → activate (manifest) → smoke
  throw new Error('Importação real não implementada até o smoke n8n (Account token + n8n provisionado).');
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
  run({ dir: get('--dir') || 'isaque-v1', dryRun: args.includes('--dry-run'), smokeTested: args.includes('--i-confirmed-smoke-tested') })
    .then((r) => console.log('OK:', JSON.stringify(r))).catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
}
