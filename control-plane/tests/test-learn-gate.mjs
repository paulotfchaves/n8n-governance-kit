// test-learn-gate.mjs — valida que o Stop hook AVISA (sem bloquear) quando ha falhas abertas.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'learn-gate.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

// learn-gate sempre sai 0 (nunca bloqueia); devolve o stdout
function run(queueContent) {
  const dir = mkdtempSync(join(tmpdir(), 'learn-'));
  try {
    if (queueContent !== null) {
      mkdirSync(join(dir, 'docs', 'n8n-ops-log'), { recursive: true });
      writeFileSync(join(dir, 'docs', 'n8n-ops-log', 'learning-queue.jsonl'), queueContent);
    }
    return execFileSync('bash', [HOOK], { env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const open = run('{"status":"open","workflow_id":"wf_1"}\n{"status":"resolved","workflow_id":"wf_0"}\n');
t('fila com 1 open → avisa (/aprender)', /aprender/.test(open) && open.includes('💡'));
t('conta certo (1 falha)', /Há 1 falha/.test(open));

const clean = run('{"status":"resolved","workflow_id":"wf_0"}\n');
t('so resolved → nao avisa', clean.trim() === '');

const none = run(null);
t('sem fila → nao avisa', none.trim() === '');

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (learn-gate)`);
process.exit(fails === 0 ? 0 : 1);
