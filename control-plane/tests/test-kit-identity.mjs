// test-kit-identity.mjs — ensures buildKitZip bakes .equipe/identity.json + version.json when
// it receives `identity`, and does NOT create .equipe/ when it does not.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildKitZip } from '../onboarding/kit-builder.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT_KIT = join(HERE, '..', '..', 'client-kit');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

const tmp = mkdtempSync(join(tmpdir(), 'kit-id-'));
const out = mkdtempSync(join(tmpdir(), 'kit-id-out-'));
try {
  const identity = { provisioning_id: 'P1', email: 'a@b.com', plano: 'default', control_url: 'https://control.example.com', update_token: 'tok123', kit_version: 'v1' };
  const { zipPath } = buildKitZip(CLIENT_KIT, tmp, 'idtest', {}, identity);
  execFileSync('unzip', ['-o', '-q', zipPath, '-d', out]);

  const id = JSON.parse(readFileSync(join(out, '.equipe', 'identity.json'), 'utf8'));
  t('identity.json baked (provisioning_id+email)', id.provisioning_id === 'P1' && id.email === 'a@b.com');
  t('update_token present', id.update_token === 'tok123');
  t('control_url present', id.control_url === 'https://control.example.com');

  const ver = JSON.parse(readFileSync(join(out, '.equipe', 'version.json'), 'utf8'));
  t('version.json baked', ver.kit_version === 'v1' && Array.isArray(ver.applied_updates) && ver.applied_updates.length === 0);

  // no identity → no .equipe
  const { zipPath: z2 } = buildKitZip(CLIENT_KIT, tmp, 'noid', {});
  const listing = execFileSync('unzip', ['-Z1', z2], { encoding: 'utf8' });
  t('no identity → no .equipe in zip', !/\.equipe\//.test(listing));
  t('CLAUDE.md still in zip (sanity)', /(^|\n)CLAUDE\.md(\n|$)/.test(listing));
} finally {
  rmSync(tmp, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
}
console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (kit-identity)`);
process.exit(fails === 0 ? 0 : 1);
