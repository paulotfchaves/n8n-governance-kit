// test-capture-failure.mjs — validates that the hook queues executions with ERROR and ignores successful ones.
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
t('execution with error → open entry in queue', /"status":"open"/.test(err) && err.includes('wf_1'));
t('captures the error digest', /ECONNREFUSED/.test(err));

const ok = run('{"tool_name":"mcp__n8n-api__n8n_execute_workflow","tool_input":{"id":"wf_2"},"tool_response":{"status":"success","finished":true}}');
t('successful execution → nothing in queue', ok === '');

const benign = run('{"tool_name":"mcp__n8n-api__n8n_get_execution","tool_input":{"id":"wf_3"},"tool_response":{"status":"success","error":"","finished":true}}');
t('success with error:"" → nothing in queue (no false positive)', benign === '');

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (capture-failure)`);
process.exit(fails === 0 ? 0 : 1);
