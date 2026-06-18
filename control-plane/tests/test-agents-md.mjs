// test-agents-md.mjs — garante que AGENTS.md existe e cobre as ancoras de governanca.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENTS = join(HERE, '..', '..', 'client-kit', 'AGENTS.md');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

let txt = '';
try { txt = readFileSync(AGENTS, 'utf8'); } catch { /* falha abaixo */ }
t('AGENTS.md existe e nao-vazio', txt.length > 200);
for (const anchor of ['/n8n-ops', 'aprova', 'backup', 'settings.local.json', 'native', 'Railway']) {
  t(`cobre ancora "${anchor}"`, txt.toLowerCase().includes(anchor.toLowerCase()));
}

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (agents-md)`);
process.exit(fails === 0 ? 0 : 1);
