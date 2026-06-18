// test-auto-backup.mjs — valida extracao de id + path do hook (modo dry-run, sem rede).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'auto-backup.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };
const run = (payload) => execFileSync('bash', [HOOK], {
  input: payload, encoding: 'utf8',
  env: { ...process.env, BACKUP_DRY_RUN: '1', CLAUDE_PROJECT_DIR: '/tmp/kit-test' },
}).trim();

const withId = run('{"tool_name":"mcp__n8n-api__n8n_update_workflow","tool_input":{"id":"abc123","name":"x"}}');
t('dry-run imprime path com o id', withId.startsWith('/tmp/kit-test/workflows/backups/abc123__pre-mutation__'));
t('path termina em .json', withId.endsWith('.json'));

const withWorkflowId = run('{"tool_input":{"workflowId":"wf_9"}}');
t('aceita workflowId', withWorkflowId.includes('/workflows/backups/wf_9__pre-mutation__'));

const noId = run('{"tool_name":"mcp__n8n-api__n8n_create_workflow","tool_input":{"name":"novo"}}');
t('sem id (create) → saida vazia', noId === '');

const nodeBefore = run('{"tool_input":{"id":"WF","nodes":[{"id":"NODE"}]}}');
t('pega id do workflow, nao do node', nodeBefore.includes('/workflows/backups/WF__pre-mutation__'));

const traversal = run('{"tool_input":{"id":"../../etc/x"}}');
t('id com path traversal → saida vazia', traversal === '');

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (auto-backup)`);
process.exit(fails === 0 ? 0 : 1);
