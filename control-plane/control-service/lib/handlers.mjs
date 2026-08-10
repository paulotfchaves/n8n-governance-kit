// handlers.mjs — logica pura das rotas (Request parseado -> { status, body }). As route handlers do
// Next.js (app/api/*) sao glue fino em volta destas funcoes. Recebem `pool` injetado → testaveis.
import { verifyHublaToken, parseHublaEvent } from './hubla-webhook.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from './buyers.mjs';
import { recordRequest } from './provision-requests.mjs';
import { verifyUpdateToken, newProvisioningId } from './identity.mjs';
import { checkProvisionLimit } from './limits.mjs';
import { isFreeMode } from './free-mode.mjs';
import { ensureRetentionTimer } from './purge.mjs';

// O e-mail escolhido no modo grátis vira o login do n8n, e quem valida de verdade é o n8n com
// `z.string().email()`. Este regex é **o mesmo** do zod 3.25.67 embarcado no n8n 2.33.7 (extraído de
// `node_modules/zod/dist/esm/v3/types.js`, usado por `UserUpdateRequestDto.email`), para que o portão
// não seja mais frouxo que o destino. Rejeita, além de `a@b`/`joao@localhost`/`x@y.`: local-part com
// acento (`joão@empresa.com` — o produto é pt-BR, isso não é caso exótico), ponto inicial (`.joao@`),
// pontos consecutivos (`joao..silva@`) e rótulo de domínio começando com hífen (`joao@-empresa.com`).
// Sem isso o endereço passa no formulário, quebra no `PATCH /rest/me` ~12 min depois, e o usuário
// degrada em silêncio para credencial que ele não escolheu.
// Deliberadamente NÃO é um validador RFC 5322 — é a regra prática do n8n, nada além dela.
const isEmail = (s) => typeof s === 'string' && /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i.test(s);

// senha do owner n8n: 8 a 64 caracteres, ao menos 1 maiúscula e 1 dígito. Teto de 64 espelha o
// MAX_LENGTH do password.schema do n8n (@n8n/api-types) — acima disso o PATCH /me/password é rejeitado.
export const isValidPassword = (s) => typeof s === 'string' && s.length >= 8 && s.length <= 64 && /[A-Z]/.test(s) && /[0-9]/.test(s);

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

// POST /api/solicitar — registra a solicitacao + gate. No modo grátis autoriza sem comprador.
// request_ip não é mais encanado para o record (recordRequest grava NULL de qualquer forma).
export async function handleSolicitar(pool, { email, project_name, user_agent }, deps = {}) {
  const { getBuyer = getBuyerByEmail, record = recordRequest } = deps;
  if (!isEmail(email)) return { status: 400, body: { authorized: false, reason: 'email_invalido' } };
  ensureRetentionTimer(pool); // sem boot próprio (Next.js): a retenção arma no 1º handler, no-op depois.

  if (isFreeMode()) {
    // sem comprador: a tentativa continua registrada, e o id é efêmero (não há linha em buyers).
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

// POST /api/provision — modo grátis: sem comprador, sem limite (infra na conta Railway do próprio
// usuário). REQUIRE_PURCHASE=1 volta o gate. Token Railway NUNCA persiste — fica na closure do
// startBackground (provision-job).
export async function handleProvisionStart(pool, input, deps) {
  const { email, name, railway_token, workspace_id, dry_run, owner_password } = input;
  const { startBackground, getBuyer = getBuyerByEmail, checkLimit = checkProvisionLimit } = deps;
  if (!name) return { status: 400, body: { error: 'faltam_campos', need: ['name', 'railway_token'] } };
  if (!dry_run && !railway_token) return { status: 400, body: { error: 'faltam_campos', need: ['railway_token'] } };
  if (!isEmail(email)) return { status: 400, body: { error: 'email_invalido' } };
  ensureRetentionTimer(pool); // sem boot próprio (Next.js): a retenção arma no 1º handler, no-op depois.

  let buyer = null;
  if (isFreeMode()) {
    // dry_run não provisiona nada e nunca chega na troca de identidade — exigir senha ali só quebraria
    // o plano-only sem proteger coisa alguma.
    if (!dry_run && !isValidPassword(owner_password)) {
      // `regra` é exibido literalmente no painel (app/page.js) — é copy de usuário, não código de erro.
      return { status: 400, body: { error: 'senha_invalida', regra: 'de 8 a 64 caracteres, com pelo menos 1 letra maiúscula e 1 número' } };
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

// Claim atomico da credencial do owner n8n: UMA unica instrucao le o pre-image e apaga a coluna.
// `old` (self-join) varre sob o snapshot da instrucao, entao RETURNING devolve os valores de ANTES
// do UPDATE; o lock de linha do proprio UPDATE + o re-check de `p.n8n_owner_email IS NOT NULL` sob
// READ COMMITTED (EvalPlanQual) serializa concorrentes: quem chega depois re-avalia a qual contra a
// versao nova (ja NULL), falha, e recebe 0 linhas. Nada aqui depende de ordem de avaliacao de CTE —
// o Postgres nao documenta que um `WITH claimed` roda antes de um `WITH wiped`, e se invertesse o
// vencedor perderia a credencial apagando-a sem nunca devolve-la.
// HAZARD (at-most-once, nao exactly-once): se a conexao cair depois do commit, a credencial ja foi
// apagada e o chamador ve um erro — ela esta perdida, sem recuperacao. Tradeoff aceito de proposito:
// a propriedade que importa aqui e deteccao (duas entregas = alguem mais leu a senha), nao entrega
// garantida; a recuperacao do leigo e trocar a senha pelo proprio n8n.
export const CLAIM_OWNER_SQL = `UPDATE provisions p
   SET n8n_owner_email=NULL, n8n_owner_password=NULL, updated_at=now()
  FROM provisions old
 WHERE p.id=$1 AND old.id=p.id AND p.n8n_owner_email IS NOT NULL
RETURNING old.n8n_owner_email AS email, old.n8n_owner_password AS password`;

// GET /api/status/:id — estado faseado (sem token). Credencial gerada sai UMA vez, num claim atomico.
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
