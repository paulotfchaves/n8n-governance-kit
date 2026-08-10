// test-kit-distribution.mjs — ensures .gitignore and AGENTS.md are included in the distributed zip.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildKitZip } from '../onboarding/kit-builder.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT_KIT = join(HERE, '..', '..', 'client-kit');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

const tmp = mkdtempSync(join(tmpdir(), 'kit-dist-'));
try {
  const { zipPath } = buildKitZip(CLIENT_KIT, tmp, 'disttest', {});
  const listing = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  t('.gitignore in zip', /(^|\n)\.gitignore(\n|$)/.test(listing));
  t('AGENTS.md in zip', /(^|\n)AGENTS\.md(\n|$)/.test(listing));
  t('preferencias.json in zip', /(^|\n)preferencias\.json(\n|$)/.test(listing));
  t('CLAUDE.md still in zip (sanity)', /(^|\n)CLAUDE\.md(\n|$)/.test(listing));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (kit-distribution)`);
process.exit(fails === 0 ? 0 : 1);
