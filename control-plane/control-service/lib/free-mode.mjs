// free-mode.mjs — modo grátis: sem gate de compra, limite mensal por IP.
// REQUIRE_PURCHASE=1 restaura o gate de comprador (usado só pela instância paga do autor).
export const FREE_MONTHLY_LIMIT_PER_IP = Number(process.env.FREE_MONTHLY_LIMIT_PER_IP || 2);

export function isFreeMode() {
  return process.env.REQUIRE_PURCHASE !== '1';
}

export async function checkIpLimit(pool, ip, now = new Date()) {
  const limit = FREE_MONTHLY_LIMIT_PER_IP;
  // sem IP não há como limitar → nega, em vez de liberar sem controle.
  if (!ip) return { allowed: false, count: null, limit };
  const r = await pool.query(
    `SELECT count(*)::int AS n FROM provisions
     WHERE request_ip=$1 AND created_at >= date_trunc('month', $2::timestamptz)`,
    [ip, now.toISOString()],
  );
  const count = r.rows[0].n;
  return { allowed: count < limit, count, limit };
}
