// purge.mjs — declared PII retention (the collection in provision_requests STAYS, with purpose; see
// README/Task 10). Two distinct surfaces: immediate purge of the owner credential when it no longer
// serves a purpose (full swap → password NULL), and age-based retention for data that must survive
// for a period (show-once password, request trail). download_token and n8n_url are NEVER purged —
// the download keeps working after the credential expires.
// Env vars are read PER CALL (Task 2 convention), never at module top-level.

const requestRetentionDays = () => Number(process.env.REQUEST_RETENTION_DAYS) || 30;
const credRetentionHours = () => Number(process.env.CRED_RETENTION_HOURS) || 72;

// Immediate purge of the owner credential, conditional on password being NULL (full swap: the chosen
// email has become the n8n login and no longer serves a purpose after provisioning). The
// `AND n8n_owner_password IS NULL` guard ensures the show-once row (generated password not yet
// delivered) is NOT touched. Also nulls the legacy request_ip. download_token is left intact.
export async function purgeProvisionPii(pool, provisionId) {
  const r = await pool.query(
    `UPDATE provisions
        SET n8n_owner_email = NULL, request_ip = NULL, updated_at = now()
      WHERE id = $1 AND n8n_owner_password IS NULL`,
    [provisionId],
  );
  return { purged: r.rowCount > 0 };
}

// Request trail retention: deletes requests older than REQUEST_RETENTION_DAYS.
export async function purgeOldRequests(pool, days = requestRetentionDays()) {
  const r = await pool.query(
    `DELETE FROM provision_requests WHERE created_at < now() - ($1 || ' days')::interval`,
    [String(days)],
  );
  return { deleted: r.rowCount };
}

// Show-once credential retention: nulls n8n_owner_email/n8n_owner_password for rows whose updated_at
// is older than CRED_RETENTION_HOURS (the user has had time to record the password shown once).
// download_token and n8n_url are NEVER removed — the download keeps working after the credential expires.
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

// Lazy-idempotent scheduling: the control-service is a Next.js app with no dedicated server process,
// so there is no single boot moment to arm a timer. The first handler that needs it arms the interval
// (24 h) and runs both purges once at startup; subsequent calls are no-ops (module-level guard).
// `.unref()` prevents the interval from keeping the process alive.
let _armed = false;
export function ensureRetentionTimer(pool) {
  if (_armed) return;
  _armed = true;
  const sweep = () => Promise.allSettled([purgeOldRequests(pool), purgeStaleCredentials(pool)]);
  void sweep(); // "on startup"
  setInterval(sweep, 24 * 60 * 60 * 1000).unref();
}
