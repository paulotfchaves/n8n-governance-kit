// proof-claim-atomicity.mjs — prova de regressao da entrega-uma-vez-so da credencial do owner n8n.
//
// NAO faz parte do `npm test` (precisa de Postgres real com concorrencia de verdade). Rode:
//   docker run -d --name pg-claim -e POSTGRES_PASSWORD=test -e POSTGRES_DB=equipe_test -p 55432:5432 postgres:16
//   until docker exec pg-claim pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
//   TEST_DATABASE_URL=postgres://postgres:test@localhost:55432/equipe_test npm run proof:claim
//
// O que a prova estabelece:
//  1. Com o statement real (CLAIM_OWNER_SQL), duas chamadas concorrentes na MESMA linha produzem
//     exatamente 1 vencedor — e o vencedor recebe email+senha reais, nao NULL.
//  2. Com um MUTANTE do statement (sem `AND p.n8n_owner_email IS NOT NULL`, que e o que da a
//     serializacao no re-check de EvalPlanQual), as duas chamadas vencem. Isso e o que prova que o
//     item 1 nao e vacuo: se o mutante tambem desse 1 vencedor, o harness nao estaria criando
//     sobreposicao real e a prova nao valeria nada.
//  3. A sobreposicao e FORCADA, nao esperada da sorte do escalonador: uma terceira conexao segura a
//     linha com `SELECT ... FOR UPDATE` numa transacao aberta; as duas chamadas sao disparadas e a
//     prova espera ver os DOIS backends bloqueados em lock (pg_stat_activity) antes de liberar. Com
//     isso a segunda chamada entra obrigatoriamente no caminho de update concorrente (EvalPlanQual).
//
// As duas chamadas usam conexoes INDEPENDENTES (`pg.Client` separados, um backend Postgres cada) —
// um unico Client (ou Pool com max:1) serializaria no driver e nao exercitaria lock nenhum.
import pg from 'pg';
import { performance } from 'node:perf_hooks';
import { runMigrations } from '../lib/db.mjs';
import { handleStatus, CLAIM_OWNER_SQL } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('proof-claim');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL (Postgres real) — a prova de atomicidade do claim precisa de banco');

const REPS = Number(process.env.PROOF_REPS || 12);
const ID = 'proof-claim-row';
const EMAIL = 'owner@proof.local';
const PASS = 'segredo-do-owner-9z';

// Mutante: remove exatamente o que da a serializacao. Sem o predicado, o re-check de EvalPlanQual
// nao tem nada pra falhar e a segunda chamada tambem atualiza + retorna o pre-image.
const MUTANT_SQL = CLAIM_OWNER_SQL.replace(/\s+AND\s+p\.n8n_owner_email\s+IS\s+NOT\s+NULL/i, '');

const connect = async () => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const pidOf = async (c) => (await c.query('SELECT pg_backend_pid() pid')).rows[0].pid;

const pool = new pg.Pool({ connectionString: url });
await runMigrations(pool);
await pool.end();

const setup = await connect();   // seed + observacao de pg_stat_activity
const gate = await connect();    // segura a linha p/ forcar sobreposicao
const A = await connect();       // chamador 1 — backend proprio
const B = await connect();       // chamador 2 — backend proprio
const pidA = await pidOf(A);
const pidB = await pidOf(B);
const pidGate = await pidOf(gate);

console.log(`\nconexoes: A pid=${pidA}  B pid=${pidB}  gate pid=${pidGate}  (pg.Client independentes)`);
t('A e B em backends distintos (nao serializam no driver)', pidA !== pidB && pidA !== pidGate && pidB !== pidGate);
t('mutante difere do statement real (predicado de serializacao removido)', MUTANT_SQL !== CLAIM_OWNER_SQL);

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

// Espera os dois backends aparecerem bloqueados em lock. Retorna o que observou (evidencia de que a
// sobreposicao existiu de fato, em vez de assumir).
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

// Dois claimers, mesma assinatura: um pelo caminho de producao (handleStatus), outro por SQL cru —
// o cru e o que permite trocar o statement pelo mutante sem tocar em handlers.mjs.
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
  console.log(`\n=== ${label} ${forced ? '[sobreposicao forcada]' : '[Promise.all puro]'} ===`);
  const rows = []; const creds = []; let overlapped = 0; let bothBlocked = 0; let allWiped = true;
  for (let i = 1; i <= REPS; i++) {
    const r = await rep(claim, forced);
    rows.push(r.winnersRows); creds.push(r.winnersCred);
    if (r.overlapMs > 0) overlapped++;
    if (r.waiters.length >= 2) bothBlocked++;
    if (!r.wiped) allWiped = false;
    const w = r.waiters.map((x) => `${x.pid}:${x.wait_event}`).join(',') || '-';
    console.log(
      `rep ${String(i).padStart(2)}: linhas=${r.winnersRows} credReal=${r.winnersCred}` +
      ` A={rows:${r.ra.rows},pass:${JSON.stringify(r.ra.password)}} B={rows:${r.rb.rows},pass:${JSON.stringify(r.rb.password)}}` +
      ` overlap=${r.overlapMs.toFixed(1)}ms bloqueados=[${w}] apagou=${r.wiped}`,
    );
  }
  const max = Math.max(...rows); const min = Math.min(...rows);
  console.log(`resumo: linhas devolvidas por rep min=${min} max=${max} | credReal max=${Math.max(...creds)}` +
    ` | reps com intervalos sobrepostos=${overlapped}/${REPS} | reps com 2 backends em lock=${bothBlocked}/${REPS}` +
    ` | credencial apagada no fim=${allWiped}`);
  return { rows, creds, overlapped, bothBlocked, allWiped };
}

// 1) Caminho de producao, sobreposicao forcada.
const prod = await suite('CORRETO — handleStatus (caminho de producao)', viaHandler, true);
t('correto/handleStatus: exatamente 1 linha devolvida em todas as reps', prod.rows.every((n) => n === 1));
t('correto/handleStatus: o vencedor recebe a senha REAL (nao null/undefined)', prod.creds.every((n) => n === 1));
t('correto/handleStatus: sobreposicao real — 2 backends bloqueados em lock em todas as reps', prod.bothBlocked === REPS);
t('correto/handleStatus: intervalos das duas chamadas se cruzam em todas as reps', prod.overlapped === REPS);
t('correto/handleStatus: credencial fica NULL na linha depois do claim', prod.allWiped);

// 2) Mesmo statement, mesmo wrapper do mutante — controle p/ isolar a unica variavel (o predicado).
const ctrl = await suite('CORRETO — SQL cru (mesmo wrapper do mutante)', viaSql(CLAIM_OWNER_SQL), true);
t('correto/SQL cru: exatamente 1 linha devolvida em todas as reps', ctrl.rows.every((n) => n === 1));
t('correto/SQL cru: vencedor com senha real', ctrl.creds.every((n) => n === 1));

// 3) MUTANTE — tem que quebrar. Se nao quebrar, o harness nao cria sobreposicao e a prova e vacua.
const mut = await suite('MUTANTE — sem `AND p.n8n_owner_email IS NOT NULL`', viaSql(MUTANT_SQL), true);
t('MUTANTE devolve 2 linhas em pelo menos 1 rep (prova NAO e vacua)', Math.max(...mut.rows) === 2);
console.log(`\nmutante: reps com 2 linhas = ${mut.rows.filter((n) => n === 2).length}/${REPS};` +
  ` reps com 2 credenciais reais = ${mut.creds.filter((n) => n === 2).length}/${REPS}`);

// 4) Sem forcar nada: a corrida "natural" que o painel produz. Nao prova serializacao (o segundo
//    pode simplesmente rodar depois), mas confirma que o caminho normal nunca entrega duas vezes.
const nat = await suite('CORRETO — handleStatus sem forcar sobreposicao', viaHandler, false);
t('correto/corrida natural: nunca mais de 1 vencedor', nat.rows.every((n) => n === 1));

// 5) Chamadas repetidas: da 2a em diante o resto do status continua vindo.
await seed();
const s1 = await handleStatus(setup, ID);
const s2 = await handleStatus(setup, ID);
const s3 = await handleStatus(setup, ID);
console.log(`\n1a: n8n_owner=${JSON.stringify(s1.body.n8n_owner)}\n2a: ${JSON.stringify(s2.body)}\n3a: ${JSON.stringify(s3.body)}`);
t('sequencial: 1a chamada traz email+senha reais', s1.body.n8n_owner?.email === EMAIL && s1.body.n8n_owner?.password === PASS);
t('sequencial: 2a e 3a chamadas trazem n8n_owner null', s2.body.n8n_owner === null && s3.body.n8n_owner === null);
t('sequencial: 2a e 3a mantem state/phases/n8n_url/download_url',
  [s2.body, s3.body].every((b) => b.state === 'ready' && Array.isArray(b.phases) && b.phases.length === 1
    && b.n8n_url === 'https://proof.up.railway.app' && b.download_url === '/api/download/proof-tok'));

await setup.query('DELETE FROM provisions WHERE id=$1', [ID]);
await Promise.all([setup.end(), gate.end(), A.end(), B.end()]);
done();
