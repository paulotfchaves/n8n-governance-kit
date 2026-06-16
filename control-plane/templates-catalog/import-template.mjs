// import-template.mjs — importa um template (manifest + workflows JSON) num n8n, com ID-REMAP mecânico.
// O coração (remap) é PURO e auto-testável (--self-test). As chamadas à API n8n são [VERIFY]
// (precisam de n8n real + os JSONs sanitizados). Sem isso, só --dry-run.
//
// Uso:
//   node import-template.mjs --dir isaque-v1 --dry-run
//   node import-template.mjs --dir isaque-v1 --self-test          # valida a lógica de remap
//   N8N_URL=.. N8N_TOKEN=.. node import-template.mjs --dir isaque-v1 --i-confirmed-smoke-tested

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

// ---- NÚCLEO PURO (testável sem n8n) ----------------------------------------
// Troca as referências de credencial (por id de origem → novo id) em todos os nós.
export function remapCredentials(wf, credMap) {
  for (const node of wf.nodes || []) {
    if (!node.credentials) continue;
    for (const type of Object.keys(node.credentials)) {
      const ref = node.credentials[type];
      if (ref && credMap[ref.id]) ref.id = credMap[ref.id];
    }
  }
  return wf;
}

// Religa referências cruzadas entre workflows (executeWorkflow/toolWorkflow): id-origem → novo id.
export function remapWorkflowRefs(wf, idMap) {
  for (const node of wf.nodes || []) {
    const w = node.parameters && node.parameters.workflowId;
    if (w && typeof w === 'object' && idMap[w.value]) w.value = idMap[w.value];
    // forma alternativa: workflowId string direto
    if (typeof node.parameters?.workflowId === 'string' && idMap[node.parameters.workflowId]) {
      node.parameters.workflowId = idMap[node.parameters.workflowId];
    }
  }
  return wf;
}

// ---- API n8n ([VERIFY] — exige n8n real) -----------------------------------
async function n8n(method, path, token, url, body) {
  const res = await fetch(`${url.replace(/\/$/, '')}/api/v1${path}`, {
    method, headers: { 'X-N8N-API-KEY': token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`n8n ${method} ${path} → ${res.status}`);
  return res.json();
}

function loadManifest(dir) {
  const p = join(HERE, dir, 'manifest.yaml');
  if (!existsSync(p)) throw new Error(`manifest não encontrado: ${p}`);
  return readFileSync(p, 'utf8'); // parse real de YAML é [VERIFY] (sem dep aqui); dry-run só lista
}

function listWorkflowJsons(dir) {
  const wdir = join(HERE, dir, 'workflows');
  if (!existsSync(wdir)) return [];
  return readdirSync(wdir).filter((f) => f.endsWith('.json'));
}

async function run({ dir, dryRun, smokeTested }) {
  const manifest = loadManifest(dir);
  const jsons = listWorkflowJsons(dir);
  console.log(`▶ Template: ${dir}`);
  console.log(`  manifest: ${manifest.split('\n').length} linhas`);
  console.log(`  workflows JSON presentes: ${jsons.length}${jsons.length ? ' (' + jsons.join(', ') + ')' : ' — DATA STEP pendente (exportar+sanitizar via @n8n-ops)'}`);

  if (dryRun) {
    console.log('  [DRY-RUN] plano: criar credenciais → schema → seeds → importar workflows (remap 2 passos) → ativar → smoke');
    return { dryRun: true, jsons: jsons.length };
  }
  if (!smokeTested) throw new Error('Run real bloqueado: smoke test pendente (--i-confirmed-smoke-tested).');
  if (jsons.length === 0) throw new Error('Sem workflows JSON — exporte+sanitize antes (ver IMPORT-SPEC.md).');
  // [VERIFY] importação real: createCredentials → applySchema → seeds → 2-pass remap → activate → smoke
  throw new Error('Importação real não implementada até o DATA STEP (JSONs) + smoke n8n estarem prontos.');
}

// ---- self-test do remap (não toca rede) ------------------------------------
function selfTest() {
  let fails = 0;
  const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };

  const wf = {
    id: 'OLDWF1',
    nodes: [
      { name: 'pg', credentials: { postgres: { id: 'OLDCRED', name: 'x' } } },
      { name: 'call', parameters: { workflowId: { value: 'OLDWF2' } } },
      { name: 'call2', parameters: { workflowId: 'OLDWF2' } },
    ],
  };
  remapCredentials(wf, { OLDCRED: 'NEWCRED' });
  t('credencial remapeada', wf.nodes[0].credentials.postgres.id === 'NEWCRED');
  remapWorkflowRefs(wf, { OLDWF2: 'NEWWF2' });
  t('workflowId.value remapeado', wf.nodes[1].parameters.workflowId.value === 'NEWWF2');
  t('workflowId string remapeado', wf.nodes[2].parameters.workflowId === 'NEWWF2');
  // não toca o que não está no mapa
  const wf2 = { nodes: [{ credentials: { redis: { id: 'KEEP' } } }] };
  remapCredentials(wf2, { OTHER: 'X' });
  t('id fora do mapa preservado', wf2.nodes[0].credentials.redis.id === 'KEEP');

  console.log(fails === 0 ? '\n🎉 remap OK' : `\n💥 ${fails} falha(s)`);
  process.exit(fails === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes('--self-test')) selfTest();
  run({ dir: get('--dir') || 'isaque-v1', dryRun: args.includes('--dry-run'), smokeTested: args.includes('--i-confirmed-smoke-tested') })
    .then((r) => console.log('OK:', JSON.stringify(r))).catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
}
