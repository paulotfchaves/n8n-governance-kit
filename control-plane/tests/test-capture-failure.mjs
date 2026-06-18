// test-capture-failure.mjs — valida que o hook enfileira execucoes com ERRO e ignora as OK.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'capture-failure.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

function run(payload) {
  const dir = mkdtempSync(join(tmpdir(), 'cap-'));
  try {
    execFileSync('bash', [HOOK], { input: payload, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, stdio: 'pipe' });
    const q = join(dir, 'docs', 'n8n-ops-log', 'learning-queue.jsonl');
    return existsSync(q) ? readFileSync(q, 'utf8') : '';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const err = run('{"tool_name":"mcp__n8n-api__n8n_get_execution","tool_input":{"id":"wf_1"},"tool_response":{"status":"error","data":{"resultData":{"error":{"message":"ECONNREFUSED at node Buscar Pedido"}}}}}');
t('execucao com erro → entrada open na fila', /"status":"open"/.test(err) && err.includes('wf_1'));
t('captura o digest do erro', /ECONNREFUSED/.test(err));

const ok = run('{"tool_name":"mcp__n8n-api__n8n_execute_workflow","tool_input":{"id":"wf_2"},"tool_response":{"status":"success","finished":true}}');
t('execucao OK → nada na fila', ok === '');

const benign = run('{"tool_name":"mcp__n8n-api__n8n_get_execution","tool_input":{"id":"wf_3"},"tool_response":{"status":"success","error":"","finished":true}}');
t('sucesso com error:"" → nada na fila (sem falso-positivo)', benign === '');

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (capture-failure)`);
process.exit(fails === 0 ? 0 : 1);
