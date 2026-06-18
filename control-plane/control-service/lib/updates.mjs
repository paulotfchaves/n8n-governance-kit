// updates.mjs — publica uma versao de update no updates_registry (fonte do /api/atualizar).
// buildUpdatePayload e puro (valida + monta); publishUpdate faz o INSERT idempotente.
const VERSION_RE = /^\d{4}-\d{2}$/;

export function buildUpdatePayload({ version, changelog = '', workflows = [], knowledge = [], skills = [], minKitVersion = null }) {
  if (!VERSION_RE.test(String(version || ''))) throw new Error('version deve ser YYYY-MM zero-padded (ex: 2026-07)');
  return {
    version,
    artifacts: { workflows, knowledge, skills, changelog },
    min_kit_version: minKitVersion,
  };
}

export async function publishUpdate(pool, payload) {
  const r = await pool.query(
    `INSERT INTO updates_registry (version, artifacts, min_kit_version)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (version) DO UPDATE SET artifacts=$2::jsonb, min_kit_version=$3, published_at=now()
     RETURNING version`,
    [payload.version, JSON.stringify(payload.artifacts), payload.min_kit_version],
  );
  return r.rows[0].version;
}
