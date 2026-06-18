// publish-update.mjs — CLI: publica um update mensal no updates_registry (fonte do /api/atualizar).
// Uso:
//   node publish-update.mjs --version 2026-07 --changelog "..." [--manifest manifesto.json] [--min-kit-version v1]
// manifesto (opcional) = { workflows:[...], knowledge:[...], skills:[...], changelog:"..." }
// Requer DATABASE_URL no ambiente.
import { readFileSync } from 'node:fs';
import { getPool, closePool } from './lib/db.mjs';
import { buildUpdatePayload, publishUpdate } from './lib/updates.mjs';

const a = process.argv.slice(2);
const get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };

const manifestPath = get('--manifest');
const manifest = manifestPath ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

let payload;
try {
  payload = buildUpdatePayload({
    version: get('--version'),
    changelog: get('--changelog') ?? manifest.changelog ?? '',
    workflows: manifest.workflows ?? [],
    knowledge: manifest.knowledge ?? [],
    skills: manifest.skills ?? [],
    minKitVersion: get('--min-kit-version') ?? manifest.min_kit_version ?? null,
  });
} catch (e) {
  console.error('ERRO:', e.message);
  process.exit(2);
}

const pool = getPool();
publishUpdate(pool, payload)
  .then((v) => console.log('publicado:', v, '— workflows:', payload.artifacts.workflows.length))
  .catch((e) => { console.error('ERRO:', e.message); process.exitCode = 1; })
  .finally(() => closePool());
