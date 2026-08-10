import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { buildUpdatePayload, publishUpdate } from '../lib/updates.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('updates');

// --- PURE: validation + assembly ---
let threw = false; try { buildUpdatePayload({ version: 'julho' }); } catch { threw = true; }
t('invalid version throws', threw === true);
let threw2 = false; try { buildUpdatePayload({ version: '2026-7' }); } catch { threw2 = true; }
t('version without zero-pad throws', threw2 === true);

const p = buildUpdatePayload({ version: '2026-07', changelog: 'novos fluxos', workflows: [{ id: 'wf1' }] });
t('payload assembles version', p.version === '2026-07');
t('artifacts has workflows + changelog', p.artifacts.workflows.length === 1 && p.artifacts.changelog === 'novos fluxos');
t('artifacts has knowledge/skills default []', Array.isArray(p.artifacts.knowledge) && Array.isArray(p.artifacts.skills));

// --- INTEGRATION ---
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runMigrations(pool);
    await pool.query('TRUNCATE updates_registry');
    const v = await publishUpdate(pool, p);
    t('publishUpdate inserts', v === '2026-07');
    const row = (await pool.query('SELECT artifacts FROM updates_registry WHERE version=$1', ['2026-07'])).rows[0];
    t('artifacts persisted (jsonb)', row.artifacts.changelog === 'novos fluxos');
    await publishUpdate(pool, buildUpdatePayload({ version: '2026-07', changelog: 'v2' }));
    const row2 = (await pool.query('SELECT artifacts FROM updates_registry WHERE version=$1', ['2026-07'])).rows[0];
    t('upsert updates artifacts', row2.artifacts.changelog === 'v2');
  } finally {
    await pool.end();
  }
} else {
  console.log('⏭️  (updates) integration with database: SKIP (set TEST_DATABASE_URL)');
}
done();
