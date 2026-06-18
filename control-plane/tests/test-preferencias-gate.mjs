// test-preferencias-gate.mjs — valida que o hook bloqueia mutacao ate preferencias.json estar preenchido.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'preferencias-gate.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

// roda o hook com um CLAUDE_PROJECT_DIR temporario; devolve o exit code (0 libera, 2 bloqueia)
function runGate(prefContent) {
  const dir = mkdtempSync(join(tmpdir(), 'pref-'));
  try {
    if (prefContent !== null) writeFileSync(join(dir, 'preferencias.json'), prefContent);
    try {
      execFileSync('bash', [HOOK], { env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, stdio: 'pipe' });
      return 0;
    } catch (e) {
      return e.status;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

t('preenchido:false → bloqueia (exit 2)', runGate('{"preenchido": false}') === 2);
t('sem arquivo → bloqueia (exit 2)', runGate(null) === 2);
t('preenchido:true → libera (exit 0)', runGate('{"preenchido": true}') === 0);
t('preenchido true com espacos → libera', runGate('{ "preenchido" :  true , "nivel_linguagem":"extremo" }') === 0);
t('preenchido:true multi-linha → libera (robusto a quebra)', runGate('{\n  "preenchido":\n    true\n}') === 0);
t('preenchido:false multi-linha → bloqueia', runGate('{\n  "preenchido":\n    false\n}') === 2);

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (preferencias-gate)`);
process.exit(fails === 0 ? 0 : 1);
