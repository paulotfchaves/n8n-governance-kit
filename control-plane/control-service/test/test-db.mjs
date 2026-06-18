import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('db');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL para rodar os testes de banco');

const pool = new pg.Pool({ connectionString: url });
try {
  // limpa estado de uma run anterior
  await pool.query('DROP TABLE IF EXISTS schema_migrations, buyers, provision_requests, provisions, hubla_events, updates_registry CASCADE');

  const applied = await runMigrations(pool);
  t('001_init.sql foi aplicada', applied.includes('001_init.sql'));

  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  for (const name of ['buyers', 'provision_requests', 'provisions', 'hubla_events', 'updates_registry']) {
    t(`tabela ${name} existe`, names.includes(name));
  }

  const again = await runMigrations(pool);
  t('migration e idempotente (2a run nao reaplica)', again.length === 0);
} finally {
  await pool.end();
}
done();
