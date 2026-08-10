// test-agents-md.mjs — ensures AGENTS.md exists and covers the governance anchors.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENTS = join(HERE, '..', '..', 'client-kit', 'AGENTS.md');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

let txt = '';
try { txt = readFileSync(AGENTS, 'utf8'); } catch { /* fails below */ }
t('AGENTS.md exists and is non-empty', txt.length > 200);
for (const anchor of ['/n8n-ops', 'approv', 'backup', 'settings.local.json', 'native', 'Railway']) {
  t(`covers anchor "${anchor}"`, txt.toLowerCase().includes(anchor.toLowerCase()));
}

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (agents-md)`);
process.exit(fails === 0 ? 0 : 1);
