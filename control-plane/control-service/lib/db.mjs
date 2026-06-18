// db.mjs — pool singleton + runner de migrations (sem ORM).
import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

let _pool;
export function getPool() {
  if (!_pool) _pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  return _pool;
}
export function query(text, params) {
  return getPool().query(text, params);
}
export async function closePool() {
  if (_pool) { await _pool.end(); _pool = undefined; }
}

// Aplica todos os .sql ainda nao aplicados, em ordem, cada um numa transacao.
export async function runMigrations(pool, dir = MIGRATIONS_DIR) {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const applied = [];
  for (const f of files) {
    const seen = await pool.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [f]);
    if (seen.rowCount) continue;
    const sql = await readFile(join(dir, f), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(filename) VALUES($1)', [f]);
      await client.query('COMMIT');
      applied.push(f);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
  return applied;
}
