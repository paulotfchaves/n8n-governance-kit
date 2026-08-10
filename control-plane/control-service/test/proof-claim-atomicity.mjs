// proof-claim-atomicity.mjs — regression proof for the n8n owner credential's deliver-once guarantee.
//
// NOT part of `npm test` (requires a real Postgres with genuine concurrency). Run:
//   docker run -d --name pg-claim -e POSTGRES_PASSWORD=test -e POSTGRES_DB=equipe_test -p 55432:5432 postgres:16
//   until docker exec pg-claim pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
//   TEST_DATABASE_URL=postgres://postgres:test@localhost:55432/equipe_test npm run proof:claim
//
// What this proof establishes:
//  1. With the real statement (CLAIM_OWNER_SQL), two concurrent calls on the SAME row produce
//     exactly 1 winner — and the winner receives real email+password, not NULL.
//  2. With a MUTANT of the statement (without `AND p.n8n_owner_email IS NOT NULL`, which is what
//     gives serialization via EvalPlanQual re-check), both calls win. This proves that item 1 is
//     not vacuous: if the mutant also gave 1 winner, the harness would not be creating real overlap
//     and the proof would be worthless.
//  3. Overlap is FORCED, not left to scheduler luck: a third connection holds the row with
//     `SELECT ... FOR UPDATE` in an open transaction; both callers are launched and the proof waits
//     to see BOTH backends blocked on a lock (pg_stat_activity) before releasing. This forces the
//     second caller into the concurrent update path (EvalPlanQual).
//
// Both callers use INDEPENDENT connections (`pg.Client` instances, one Postgres backend each) —
// a single Client (or Pool with max:1) would serialize in the driver and exercise no locking at all.
import pg from 'pg';
import { performance } from 'node:perf_hooks';
import { runMigrations } from '../lib/db.mjs';
import { handleStatus, CLAIM_OWNER_SQL } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('proof-claim');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('set TEST_DATABASE_URL (real Postgres) — the claim atomicity proof requires a database');

const REPS = Number(process.env.PROOF_REPS || 12);
const ID = 'proof-claim-row';
const EMAIL = 'owner@proof.local';
const PASS = 'segredo-do-owner-9z';

// Mutant: removes exactly what provides serialization. Without the predicate, EvalPlanQual re-check
// has nothing to fail on and the second caller also updates + returns the pre-image.
const MUTANT_SQL = CLAIM_OWNER_SQL.replace(/\s+AND\s+p\.n8n_owner_email\s+IS\s+NOT\s+NULL/i, '');

const connect = async () => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const pidOf = async (c) => (await c.query('SELECT pg_backend_pid() pid')).rows[0].pid;

const pool = new pg.Pool({ connectionString: url });
await runMigrations(pool);
await pool.end();

const setup = await connect();   // seed + pg_stat_activity observation
const gate = await connect();    // holds the row to force overlap
const A = await connect();       // caller 1 — own backend
const B = await connect();       // caller 2 — own backend
const pidA = await pidOf(A);
const pidB = await pidOf(B);
const pidGate = await pidOf(gate);

console.log(`\nconnections: A pid=${pidA}  B pid=${pidB}  gate pid=${pidGate}  (independent pg.Client instances)`);
t('A and B on distinct backends (not serialized in the driver)', pidA !== pidB && pidA !== pidGate && pidB !== pidGate);
t('mutant differs from the real statement (serialization predicate removed)', MUTANT_SQL !== CLAIM_OWNER_SQL);

async function seed() {
  await setup.query(
    `INSERT INTO provisions(id, phases, state, n8n_url, download_token, n8n_owner_email, n8n_owner_password)
     VALUES ($1,'[{"name":"pronto","status":"done"}]'::jsonb,'ready','https://proof.up.railway.app','proof-tok',$2,$3)
     ON CONFLICT (id) DO UPDATE SET state=EXCLUDED.state, n8n_url=EXCLUDED.n8n_url,
       download_token=EXCLUDED.download_token, phases=EXCLUDED.phases,
       n8n_owner_email=EXCLUDED.n8n_owner_email, n8n_owner_password=EXCLUDED.n8n_owner_password`,
    [ID, EMAIL, PASS],
  );
}

// Waits for both backends to appear as blocked on a lock. Returns what was observed (evidence that
// overlap actually existed, rather than assumed).
async function waitBlocked(want = 2, timeoutMs = 5000) {
  const t0 = Date.now();
  for (;;) {
    const r = await setup.query(
      `SELECT pid, wait_event_type, wait_event FROM pg_stat_activity
        WHERE pid = ANY($1) AND wait_event_type='Lock'`, [[pidA, pidB]],
    );
    if (r.rowCount >= want || Date.now() - t0 > timeoutMs) return r.rows;
    await new Promise((res) => setTimeout(res, 10));
  }
}

// Two claimers, same signature: one via the production path (handleStatus), the other via raw SQL —
// the raw one allows swapping the statement for the mutant without touching handlers.mjs.
const viaHandler = async (client) => {
  const res = await handleStatus(client, ID);
  const o = res.body.n8n_owner;
  return { rows: o ? 1 : 0, email: o?.email ?? null, password: o?.password ?? null, body: res.body };
};
const viaSql = (sql) => async (client) => {
  const r = await client.query(sql, [ID]);
  return { rows: r.rowCount, email: r.rows[0]?.email ?? null, password: r.rows[0]?.password ?? null };
};

async function rep(claim, forced) {
  await seed();
  if (forced) {
    await gate.query('BEGIN');
    await gate.query('SELECT id FROM provisions WHERE id=$1 FOR UPDATE', [ID]);
  }
  const m = {};
  const runA = (async () => { m.a0 = performance.now(); try { return await claim(A); } finally { m.a1 = performance.now(); } })();
  const runB = (async () => { m.b0 = performance.now(); try { return await claim(B); } finally { m.b1 = performance.now(); } })();
  let waiters = [];
  if (forced) {
    waiters = await waitBlocked(2);
    await gate.query('COMMIT');
  }
  const [ra, rb] = await Promise.all([runA, runB]);
  const overlapMs = Math.min(m.a1, m.b1) - Math.max(m.a0, m.b0);
  const left = await setup.query('SELECT n8n_owner_email, n8n_owner_password FROM provisions WHERE id=$1', [ID]);
  return {
    ra, rb, waiters, overlapMs,
    winnersRows: (ra.rows > 0 ? 1 : 0) + (rb.rows > 0 ? 1 : 0),
    winnersCred: (ra.password === PASS ? 1 : 0) + (rb.password === PASS ? 1 : 0),
    wiped: left.rows[0].n8n_owner_email === null && left.rows[0].n8n_owner_password === null,
    marks: m,
  };
}

async function suite(label, claim, forced) {
  console.log(`\n=== ${label} ${forced ? '[forced overlap]' : '[pure Promise.all]'} ===`);
  const rows = []; const creds = []; let overlapped = 0; let bothBlocked = 0; let allWiped = true;
  for (let i = 1; i <= REPS; i++) {
    const r = await rep(claim, forced);
    rows.push(r.winnersRows); creds.push(r.winnersCred);
    if (r.overlapMs > 0) overlapped++;
    if (r.waiters.length >= 2) bothBlocked++;
    if (!r.wiped) allWiped = false;
    const w = r.waiters.map((x) => `${x.pid}:${x.wait_event}`).join(',') || '-';
    console.log(
      `rep ${String(i).padStart(2)}: rows=${r.winnersRows} realCred=${r.winnersCred}` +
      ` A={rows:${r.ra.rows},pass:${JSON.stringify(r.ra.password)}} B={rows:${r.rb.rows},pass:${JSON.stringify(r.rb.password)}}` +
      ` overlap=${r.overlapMs.toFixed(1)}ms blocked=[${w}] wiped=${r.wiped}`,
    );
  }
  const max = Math.max(...rows); const min = Math.min(...rows);
  console.log(`summary: rows returned per rep min=${min} max=${max} | real cred max=${Math.max(...creds)}` +
    ` | reps with overlapping intervals=${overlapped}/${REPS} | reps with 2 backends locked=${bothBlocked}/${REPS}` +
    ` | credential wiped at end=${allWiped}`);
  return { rows, creds, overlapped, bothBlocked, allWiped };
}

// 1) Production path, forced overlap.
const prod = await suite('CORRECT — handleStatus (production path)', viaHandler, true);
t('correct/handleStatus: exactly 1 row returned in all reps', prod.rows.every((n) => n === 1));
t('correct/handleStatus: winner receives the REAL password (not null/undefined)', prod.creds.every((n) => n === 1));
t('correct/handleStatus: real overlap — 2 backends locked in all reps', prod.bothBlocked === REPS);
t('correct/handleStatus: call intervals overlap in all reps', prod.overlapped === REPS);
t('correct/handleStatus: credential is NULL in the row after the claim', prod.allWiped);

// 2) Same statement, same mutant wrapper — control to isolate the single variable (the predicate).
const ctrl = await suite('CORRECT — raw SQL (same mutant wrapper)', viaSql(CLAIM_OWNER_SQL), true);
t('correct/raw SQL: exactly 1 row returned in all reps', ctrl.rows.every((n) => n === 1));
t('correct/raw SQL: winner has real password', ctrl.creds.every((n) => n === 1));

// 3) MUTANT — must break. If it does not break, the harness creates no overlap and the proof is vacuous.
const mut = await suite('MUTANT — without `AND p.n8n_owner_email IS NOT NULL`', viaSql(MUTANT_SQL), true);
t('MUTANT returns 2 rows in at least 1 rep (proof is NOT vacuous)', Math.max(...mut.rows) === 2);
console.log(`\nmutant: reps with 2 rows = ${mut.rows.filter((n) => n === 2).length}/${REPS};` +
  ` reps with 2 real credentials = ${mut.creds.filter((n) => n === 2).length}/${REPS}`);

// 4) No forcing: the "natural" race the UI produces. Does not prove serialization (the second call
//    may simply run later), but confirms the normal path never delivers twice.
const nat = await suite('CORRECT — handleStatus without forcing overlap', viaHandler, false);
t('correct/natural race: never more than 1 winner', nat.rows.every((n) => n === 1));

// 5) Repeated calls: from the 2nd call onwards the rest of the status keeps coming back.
await seed();
const s1 = await handleStatus(setup, ID);
const s2 = await handleStatus(setup, ID);
const s3 = await handleStatus(setup, ID);
console.log(`\n1st: n8n_owner=${JSON.stringify(s1.body.n8n_owner)}\n2nd: ${JSON.stringify(s2.body)}\n3rd: ${JSON.stringify(s3.body)}`);
t('sequential: 1st call returns real email+password', s1.body.n8n_owner?.email === EMAIL && s1.body.n8n_owner?.password === PASS);
t('sequential: 2nd and 3rd calls return n8n_owner null', s2.body.n8n_owner === null && s3.body.n8n_owner === null);
t('sequential: 2nd and 3rd still return state/phases/n8n_url/download_url',
  [s2.body, s3.body].every((b) => b.state === 'ready' && Array.isArray(b.phases) && b.phases.length === 1
    && b.n8n_url === 'https://proof.up.railway.app' && b.download_url === '/api/download/proof-tok'));

await setup.query('DELETE FROM provisions WHERE id=$1', [ID]);
await Promise.all([setup.end(), gate.end(), A.end(), B.end()]);
done();
