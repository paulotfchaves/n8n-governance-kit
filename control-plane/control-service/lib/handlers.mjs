// handlers.mjs — pure route logic (parsed Request → { status, body }). The Next.js route handlers
// (app/api/*) are thin glue wrappers around these functions. They receive an injected `pool` → testable.
import { verifyHublaToken, parseHublaEvent } from './hubla-webhook.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from './buyers.mjs';
import { recordRequest } from './provision-requests.mjs';
import { verifyUpdateToken, newProvisioningId } from './identity.mjs';
import { checkProvisionLimit } from './limits.mjs';
import { isFreeMode } from './free-mode.mjs';
import { ensureRetentionTimer } from './purge.mjs';

// The email chosen in free mode becomes the n8n login, and the real validator is n8n itself via
// `z.string().email()`. This regex is **the same one** from zod 3.25.67 bundled in n8n 2.33.7
// (extracted from `node_modules/zod/dist/esm/v3/types.js`, used by `UserUpdateRequestDto.email`),
// so this gate is never looser than the destination. Beyond `a@b`/`joao@localhost`/`x@y.` it also
// rejects: accented local-parts (`joão@company.com` — the product is used in pt-BR, so this is not
// exotic), leading dots (`.joao@`), consecutive dots (`joao..silva@`), and domain labels starting
// with a hyphen (`joao@-company.com`). Without this, an address passes the form, then breaks at
// `PATCH /rest/me` ~12 minutes later and the user silently gets a credential they did not choose.
// Deliberately NOT an RFC 5322 validator — this is n8n's practical rule, nothing beyond that.
const isEmail = (s) => typeof s === 'string' && /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i.test(s);

// n8n owner password: 8 to 64 characters, at least 1 uppercase and 1 digit. The 64-character ceiling
// mirrors the MAX_LENGTH in n8n's password.schema (@n8n/api-types) — above that, PATCH /me/password is rejected.
export const isValidPassword = (s) => typeof s === 'string' && s.length >= 8 && s.length <= 64 && /[A-Z]/.test(s) && /[0-9]/.test(s);

// POST /api/webhook/hubla — event-driven ingestion (token + idempotency + upsert)
export async function handleHublaWebhook(pool, { token, idempotencyKey, body, expectedToken }) {
  if (!verifyHublaToken(token, expectedToken)) return { status: 401, body: { error: 'token_invalido' } };
  const fresh = await recordHublaEvent(pool, idempotencyKey, body?.type);
  if (!fresh) return { status: 200, body: { ok: true, dedup: true } };
  const parsed = parseHublaEvent(body);
  if (parsed.action === 'ignore') return { status: 200, body: { ok: true, ignored: parsed.type } };
  const buyer = await upsertBuyerFromEvent(pool, parsed);
  return { status: 200, body: { ok: true, action: parsed.action, email: buyer?.email ?? null, status: buyer?.status ?? null } };
}

// POST /api/solicitar — records the request + gate. In free mode, authorizes without a buyer record.
// request_ip is no longer piped to the record (recordRequest stores NULL regardless).
export async function handleSolicitar(pool, { email, project_name, user_agent }, deps = {}) {
  const { getBuyer = getBuyerByEmail, record = recordRequest } = deps;
  if (!isEmail(email)) return { status: 400, body: { authorized: false, reason: 'email_invalido' } };
  ensureRetentionTimer(pool); // no dedicated boot (Next.js): retention is armed on the first handler call, no-op afterwards.

  if (isFreeMode()) {
    // no buyer record: the attempt is still recorded, and the id is ephemeral (no row in buyers).
    await record(pool, { email, project_name, user_agent, gate_result: 'free_mode' });
    return { status: 200, body: { authorized: true, provisioning_id: newProvisioningId() } };
  }

  const buyer = await getBuyer(pool, email);
  const authorized = !!buyer && buyer.status === 'whitelisted';
  const gate_result = authorized ? 'authorized' : (buyer ? `nao_elegivel_${buyer.status}` : 'nao_assinante');
  await record(pool, { email, project_name, user_agent, gate_result });
  return authorized
    ? { status: 200, body: { authorized: true, provisioning_id: buyer.provisioning_id } }
    : { status: 403, body: { authorized: false, reason: gate_result } };
}

// POST /api/provision — free mode: no buyer, no limit (infrastructure on the user's own Railway
// account). REQUIRE_PURCHASE=1 re-enables the gate. The Railway token NEVER persists — it lives
// only in the startBackground closure (provision-job).
export async function handleProvisionStart(pool, input, deps) {
  const { email, name, railway_token, workspace_id, dry_run, owner_password } = input;
  const { startBackground, getBuyer = getBuyerByEmail, checkLimit = checkProvisionLimit } = deps;
  if (!name) return { status: 400, body: { error: 'faltam_campos', need: ['name', 'railway_token'] } };
  if (!dry_run && !railway_token) return { status: 400, body: { error: 'faltam_campos', need: ['railway_token'] } };
  if (!isEmail(email)) return { status: 400, body: { error: 'email_invalido' } };
  ensureRetentionTimer(pool); // no dedicated boot (Next.js): retention is armed on the first handler call, no-op afterwards.

  let buyer = null;
  if (isFreeMode()) {
    // dry_run does not provision anything and never reaches the identity swap — requiring a password
    // there would only break plan-only dry runs without protecting anything.
    if (!dry_run && !isValidPassword(owner_password)) {
      // `regra` is displayed verbatim in the UI (app/page.js) — it is user-facing copy, not an error code.
      return { status: 400, body: { error: 'senha_invalida', regra: '8 to 64 characters, with at least 1 uppercase letter and 1 number' } };
    }
  } else {
    buyer = await getBuyer(pool, email);
    if (!buyer || buyer.status !== 'whitelisted') {
      return { status: 403, body: { error: 'nao_autorizado', reason: buyer ? `nao_elegivel_${buyer.status}` : 'nao_assinante' } };
    }
    const lim = await checkLimit(pool, buyer);
    if (!lim.allowed) return { status: 429, body: { error: 'limite_excedido', count: lim.count, limit: lim.limit } };
  }

  const provision_id = startBackground({
    buyer, projectName: name, railwayToken: railway_token,
    workspaceId: workspace_id, dryRun: dry_run,
    ownerEmail: isFreeMode() ? email : null,
    ownerPassword: isFreeMode() ? owner_password : null,
  });
  return { status: 202, body: { provision_id, status: 'requested' } };
}

// Atomic credential claim for the n8n owner: a SINGLE statement reads the pre-image and nulls the column.
// `old` (self-join) scans under the statement's snapshot, so RETURNING delivers values from BEFORE
// the UPDATE; the row-level lock of the UPDATE itself plus the re-check of `p.n8n_owner_email IS NOT NULL`
// under READ COMMITTED (EvalPlanQual) serializes concurrent callers: the second one re-evaluates the
// qual against the updated (already NULL) version, fails, and receives 0 rows. Nothing here depends on
// CTE evaluation order — Postgres does not guarantee that a `WITH claimed` runs before a `WITH wiped`,
// and if inverted the winner would lose the credential by deleting it before returning it.
// HAZARD (at-most-once, not exactly-once): if the connection drops after the commit, the credential has
// already been nulled and the caller sees an error — it is gone with no recovery. Accepted tradeoff:
// the property that matters here is detection (two deliveries = someone else read the password), not
// guaranteed delivery; the end-user recovery path is to change the password inside n8n.
export const CLAIM_OWNER_SQL = `UPDATE provisions p
   SET n8n_owner_email=NULL, n8n_owner_password=NULL, updated_at=now()
  FROM provisions old
 WHERE p.id=$1 AND old.id=p.id AND p.n8n_owner_email IS NOT NULL
RETURNING old.n8n_owner_email AS email, old.n8n_owner_password AS password`;

// GET /api/status/:id — phased state (no token). The generated credential is delivered ONCE via atomic claim.
export async function handleStatus(pool, provisionId) {
  const r = await pool.query('SELECT id, state, phases, n8n_url, download_token FROM provisions WHERE id=$1', [provisionId]);
  if (!r.rowCount) return { status: 404, body: { error: 'provision_nao_encontrado' } };
  const row = r.rows[0];

  const c = await pool.query(CLAIM_OWNER_SQL, [provisionId]);
  const owner = c.rowCount ? { email: c.rows[0].email, password: c.rows[0].password } : null;

  return {
    status: 200,
    body: {
      id: row.id, state: row.state, phases: row.phases, n8n_url: row.n8n_url,
      download_url: row.download_token ? `/api/download/${row.download_token}` : null,
      n8n_owner: owner,
    },
  };
}

// POST /api/atualizar — monthly update manifest (auth: provisioning_id + update_token)
export async function handleAtualizar(pool, { provisioningId, updateToken, masterSecret, currentVersion }) {
  if (!verifyUpdateToken(masterSecret, provisioningId, updateToken)) return { status: 401, body: { error: 'token_invalido' } };
  const buyer = await pool.query('SELECT status FROM buyers WHERE provisioning_id=$1', [provisioningId]);
  if (!buyer.rowCount || buyer.rows[0].status === 'canceled') return { status: 403, body: { error: 'assinatura_inativa' } };
  const upd = await pool.query('SELECT version, artifacts, min_kit_version FROM updates_registry ORDER BY version DESC LIMIT 1');
  if (!upd.rowCount) return { status: 200, body: { atualizado: true, version: currentVersion ?? null } };
  const latest = upd.rows[0];
  if (currentVersion && String(currentVersion) >= String(latest.version)) {
    // 200 (not 304): RFC 7230 forbids a body in 304 — the kit distinguishes by the `atualizado` field.
    return { status: 200, body: { atualizado: true, version: currentVersion } };
  }
  return { status: 200, body: { version: latest.version, artifacts: latest.artifacts, min_kit_version: latest.min_kit_version } };
}
