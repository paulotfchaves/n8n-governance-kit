// test-kit-identity.mjs — garante que buildKitZip baka .equipe/identity.json + version.json quando
// recebe `identity`, e NAO cria .equipe/ quando nao recebe.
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
  const identity = { provisioning_id: 'P1', email: 'a@b.com', plano: 'default', control_url: 'https://<control>.<SEU-DOMINIO>', update_token: 'tok123', kit_version: 'v1' };
  const { zipPath } = buildKitZip(CLIENT_KIT, tmp, 'idtest', {}, identity);
  execFileSync('unzip', ['-o', '-q', zipPath, '-d', out]);

  const id = JSON.parse(readFileSync(join(out, '.equipe', 'identity.json'), 'utf8'));
  t('identity.json bakeado (provisioning_id+email)', id.provisioning_id === 'P1' && id.email === 'a@b.com');
  t('update_token presente', id.update_token === 'tok123');
  t('control_url presente', id.control_url === 'https://<control>.<SEU-DOMINIO>');

  const ver = JSON.parse(readFileSync(join(out, '.equipe', 'version.json'), 'utf8'));
  t('version.json bakeado', ver.kit_version === 'v1' && Array.isArray(ver.applied_updates) && ver.applied_updates.length === 0);

  // sem identity → sem .equipe
  const { zipPath: z2 } = buildKitZip(CLIENT_KIT, tmp, 'noid', {});
  const listing = execFileSync('unzip', ['-Z1', z2], { encoding: 'utf8' });
  t('sem identity → sem .equipe no zip', !/\.equipe\//.test(listing));
  t('CLAUDE.md ainda no zip (sanidade)', /(^|\n)CLAUDE\.md(\n|$)/.test(listing));
} finally {
  rmSync(tmp, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
}
console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (kit-identity)`);
process.exit(fails === 0 ? 0 : 1);
