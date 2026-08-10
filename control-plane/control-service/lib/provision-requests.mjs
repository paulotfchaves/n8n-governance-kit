// provision-requests.mjs — records EVERY provision attempt, even when the gate denies it.
// request_ip is NO LONGER stored: without an IP-based gate or IP-based limit (Task 5), it serves
// neither of the two declared purposes of collection (see README/Task 10). The column remains in
// the schema for compatibility; the INSERT stores NULL unconditionally, even if the caller passes
// an IP. Applies to both free mode and paid mode.
export async function recordRequest(pool, { email, project_name, user_agent, gate_result }) {
  const r = await pool.query(
    `INSERT INTO provision_requests (request_ip, email, project_name, user_agent, gate_result)
     VALUES (NULL,$1,$2,$3,$4) RETURNING id`,
    [email ?? null, project_name ?? null, user_agent ?? null, gate_result ?? null],
  );
  return Number(r.rows[0].id);
}
