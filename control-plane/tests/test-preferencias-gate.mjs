// test-preferencias-gate.mjs — validates that the hook blocks mutation until preferencias.json is filled in.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'preferencias-gate.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

// runs the hook with a temporary CLAUDE_PROJECT_DIR; returns exit code (0 allows, 2 blocks)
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

t('preenchido:false → blocks (exit 2)', runGate('{"preenchido": false}') === 2);
t('no file → blocks (exit 2)', runGate(null) === 2);
t('preenchido:true → allows (exit 0)', runGate('{"preenchido": true}') === 0);
t('preenchido true with spaces → allows', runGate('{ "preenchido" :  true , "nivel_linguagem":"extremo" }') === 0);
t('preenchido:true multi-line → allows (robust to line breaks)', runGate('{\n  "preenchido":\n    true\n}') === 0);
t('preenchido:false multi-line → blocks', runGate('{\n  "preenchido":\n    false\n}') === 2);

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (preferencias-gate)`);
process.exit(fails === 0 ? 0 : 1);
