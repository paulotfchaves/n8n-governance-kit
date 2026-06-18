// provision-requests.mjs — registra TODA tentativa de provisao (com IP), mesmo gate negado.
export async function recordRequest(pool, { request_ip, email, project_name, user_agent, gate_result }) {
  const r = await pool.query(
    `INSERT INTO provision_requests (request_ip, email, project_name, user_agent, gate_result)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [request_ip ?? null, email ?? null, project_name ?? null, user_agent ?? null, gate_result ?? null],
  );
  return Number(r.rows[0].id);
}
