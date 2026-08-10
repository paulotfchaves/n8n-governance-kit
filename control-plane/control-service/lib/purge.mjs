// purge.mjs — retenção declarada de PII (a coleta em provision_requests FICA, com propósito; ver
// README/Task 10). Duas superfícies distintas: purga imediata da credencial do owner quando ela não
// tem mais função (swap completo → password NULL), e retenção por idade para o que precisa sobreviver
// um tempo (senha show-once, trilha de requests). download_token e n8n_url NUNCA são purgados — o
// download continua funcionando.
// Envs lidas POR CHAMADA (padrão da Task 2), nunca no topo do módulo.

const requestRetentionDays = () => Number(process.env.REQUEST_RETENTION_DAYS) || 30;
const credRetentionHours = () => Number(process.env.CRED_RETENTION_HOURS) || 72;

// Purga imediata da credencial do owner, condicional a password NULL (swap completo: o e-mail escolhido
// virou o login do n8n e não tem mais função pós-provisionamento). O `AND n8n_owner_password IS NULL`
// faz a linha show-once (senha gerada ainda por entregar) NÃO ser tocada. Zera também o request_ip
// legado. download_token intacto.
export async function purgeProvisionPii(pool, provisionId) {
  const r = await pool.query(
    `UPDATE provisions
        SET n8n_owner_email = NULL, request_ip = NULL, updated_at = now()
      WHERE id = $1 AND n8n_owner_password IS NULL`,
    [provisionId],
  );
  return { purged: r.rowCount > 0 };
}

// Retenção da trilha de solicitações: apaga requests mais velhas que REQUEST_RETENTION_DAYS.
export async function purgeOldRequests(pool, days = requestRetentionDays()) {
  const r = await pool.query(
    `DELETE FROM provision_requests WHERE created_at < now() - ($1 || ' days')::interval`,
    [String(days)],
  );
  return { deleted: r.rowCount };
}

// Retenção da credencial show-once: zera n8n_owner_email/n8n_owner_password de linhas cuja updated_at
// é mais velha que CRED_RETENTION_HOURS (o leigo já teve tempo de anotar a senha exibida uma vez).
// download_token e n8n_url NUNCA saem — o download segue funcionando após a credencial expirar.
export async function purgeStaleCredentials(pool, hours = credRetentionHours()) {
  const r = await pool.query(
    `UPDATE provisions
        SET n8n_owner_email = NULL, n8n_owner_password = NULL, updated_at = now()
      WHERE (n8n_owner_email IS NOT NULL OR n8n_owner_password IS NOT NULL)
        AND updated_at < now() - ($1 || ' hours')::interval`,
    [String(hours)],
  );
  return { purged: r.rowCount };
}

// Agendamento lazy-idempotente: o control-service é um app Next.js sem server próprio, então não há
// "boot" único onde armar um timer. O primeiro handler que precisar arma o intervalo (24h) e roda as
// duas purgas uma vez na subida; chamadas seguintes são no-op (guard de módulo). `.unref()` para não
// segurar o processo vivo.
let _armed = false;
export function ensureRetentionTimer(pool) {
  if (_armed) return;
  _armed = true;
  const sweep = () => Promise.allSettled([purgeOldRequests(pool), purgeStaleCredentials(pool)]);
  void sweep(); // "na subida"
  setInterval(sweep, 24 * 60 * 60 * 1000).unref();
}
