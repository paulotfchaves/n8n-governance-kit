// limits.mjs — limite de provisionamento de kit por mes, por plano. null = ilimitado (default de todos).
export const PLAN_LIMITS = { default: null };

export async function monthlyProvisionCount(pool, buyerId, now = new Date()) {
  const r = await pool.query(
    `SELECT count(*)::int AS n FROM provisions
     WHERE buyer_id=$1 AND created_at >= date_trunc('month', $2::timestamptz)`,
    [buyerId, now.toISOString()],
  );
  return r.rows[0].n;
}

export async function checkProvisionLimit(pool, buyer, now = new Date()) {
  const limit = Object.prototype.hasOwnProperty.call(PLAN_LIMITS, buyer.plano)
    ? PLAN_LIMITS[buyer.plano]
    : PLAN_LIMITS.default;
  if (limit == null) return { allowed: true, reason: 'ilimitado', count: null, limit: null };
  const count = await monthlyProvisionCount(pool, buyer.provisioning_id, now);
  return count >= limit
    ? { allowed: false, reason: 'limite_excedido', count, limit }
    : { allowed: true, reason: 'ok', count, limit };
}
