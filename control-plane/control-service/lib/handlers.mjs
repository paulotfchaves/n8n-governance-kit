// handlers.mjs — logica pura das rotas (Request parseado -> { status, body }). As route handlers do
// Next.js (app/api/*) sao glue fino em volta destas funcoes. Recebem `pool` injetado → testaveis.
import { verifyHublaToken, parseHublaEvent } from './hubla-webhook.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from './buyers.mjs';
import { recordRequest } from './provision-requests.mjs';
import { verifyUpdateToken } from './identity.mjs';
import { checkProvisionLimit } from './limits.mjs';

const isEmail = (s) => typeof s === 'string' && /\S+@\S+/.test(s);

// POST /api/webhook/hubla — ingestao event-driven (token + idempotencia + upsert)
export async function handleHublaWebhook(pool, { token, idempotencyKey, body, expectedToken }) {
  if (!verifyHublaToken(token, expectedToken)) return { status: 401, body: { error: 'token_invalido' } };
  const fresh = await recordHublaEvent(pool, idempotencyKey, body?.type);
  if (!fresh) return { status: 200, body: { ok: true, dedup: true } };
  const parsed = parseHublaEvent(body);
  if (parsed.action === 'ignore') return { status: 200, body: { ok: true, ignored: parsed.type } };
  const buyer = await upsertBuyerFromEvent(pool, parsed);
  return { status: 200, body: { ok: true, action: parsed.action, email: buyer?.email ?? null, status: buyer?.status ?? null } };
}

// POST /api/solicitar — registra a solicitacao (IP) + roda o gate de assinante
export async function handleSolicitar(pool, { request_ip, email, project_name, user_agent }) {
  if (!isEmail(email)) return { status: 400, body: { authorized: false, reason: 'email_invalido' } };
  const buyer = await getBuyerByEmail(pool, email);
  const authorized = !!buyer && buyer.status === 'whitelisted';
  const gate_result = authorized ? 'authorized' : (buyer ? `nao_elegivel_${buyer.status}` : 'nao_assinante');
  await recordRequest(pool, { request_ip, email, project_name, user_agent, gate_result });
  return authorized
    ? { status: 200, body: { authorized: true, provisioning_id: buyer.provisioning_id } }
    : { status: 403, body: { authorized: false, reason: gate_result } };
}

// POST /api/provision — gate (assinante + limite) → dispara o engine em background → 202.
// Token Railway NUNCA persiste — fica na closure do startBackground (provision-job).
export async function handleProvisionStart(pool, input, deps) {
  const { email, name, railway_token, workspace_id, dry_run } = input;
  const { startBackground, getBuyer = getBuyerByEmail, checkLimit = checkProvisionLimit } = deps;
  if (!name) return { status: 400, body: { error: 'faltam_campos', need: ['name', 'railway_token'] } };
  if (!dry_run && !railway_token) return { status: 400, body: { error: 'faltam_campos', need: ['railway_token'] } };
  if (!isEmail(email)) return { status: 400, body: { error: 'email_invalido' } };
  const buyer = await getBuyer(pool, email);
  if (!buyer || buyer.status !== 'whitelisted') {
    return { status: 403, body: { error: 'nao_autorizado', reason: buyer ? `nao_elegivel_${buyer.status}` : 'nao_assinante' } };
  }
  const lim = await checkLimit(pool, buyer);
  if (!lim.allowed) return { status: 429, body: { error: 'limite_excedido', count: lim.count, limit: lim.limit } };
  const provision_id = startBackground({ buyer, projectName: name, railwayToken: railway_token, workspaceId: workspace_id, dryRun: dry_run });
  return { status: 202, body: { provision_id, status: 'requested' } };
}

// GET /api/status/:id — estado faseado (sem token). Credencial gerada sai UMA vez, num claim atomico.
export async function handleStatus(pool, provisionId) {
  const r = await pool.query('SELECT id, state, phases, n8n_url, download_token FROM provisions WHERE id=$1', [provisionId]);
  if (!r.rowCount) return { status: 404, body: { error: 'provision_nao_encontrado' } };
  const row = r.rows[0];

  // Claim atomico: so UMA chamada concorrente consegue a credencial. As demais recebem 0 linhas.
  // Sem isso, duas chamadas simultaneas leem a senha antes de qualquer UPDATE, e a entrega unica
  // deixa de servir como sinal de que alguem mais leu.
  const c = await pool.query(
    `WITH claimed AS (
       SELECT n8n_owner_email AS email, n8n_owner_password AS password
         FROM provisions
        WHERE id=$1 AND n8n_owner_email IS NOT NULL
        FOR UPDATE
     ), wiped AS (
       UPDATE provisions SET n8n_owner_email=NULL, n8n_owner_password=NULL, updated_at=now()
        WHERE id=$1 AND n8n_owner_email IS NOT NULL
       RETURNING id
     )
     SELECT email, password FROM claimed`,
    [provisionId],
  );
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

// POST /api/atualizar — manifesto de update do mes (auth: provisioning_id + update_token)
export async function handleAtualizar(pool, { provisioningId, updateToken, masterSecret, currentVersion }) {
  if (!verifyUpdateToken(masterSecret, provisioningId, updateToken)) return { status: 401, body: { error: 'token_invalido' } };
  const buyer = await pool.query('SELECT status FROM buyers WHERE provisioning_id=$1', [provisioningId]);
  if (!buyer.rowCount || buyer.rows[0].status === 'canceled') return { status: 403, body: { error: 'assinatura_inativa' } };
  const upd = await pool.query('SELECT version, artifacts, min_kit_version FROM updates_registry ORDER BY version DESC LIMIT 1');
  if (!upd.rowCount) return { status: 200, body: { atualizado: true, version: currentVersion ?? null } };
  const latest = upd.rows[0];
  if (currentVersion && String(currentVersion) >= String(latest.version)) {
    // 200 (nao 304): RFC 7230 proibe body em 304 — o kit distingue pelo campo `atualizado`.
    return { status: 200, body: { atualizado: true, version: currentVersion } };
  }
  return { status: 200, body: { version: latest.version, artifacts: latest.artifacts, min_kit_version: latest.min_kit_version } };
}
