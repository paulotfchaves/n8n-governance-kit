// provision-requests.mjs — registra TODA tentativa de provisao, mesmo gate negado.
// request_ip NÃO é mais gravado: sem gate nem limite por IP (Task 5), ele não serve a nenhum dos dois
// propósitos declarados da coleta (ver README/Task 10). A coluna fica no schema por compatibilidade; o
// INSERT grava NULL fixo, mesmo que o chamador passe um IP. Vale para modo grátis E pago.
export async function recordRequest(pool, { email, project_name, user_agent, gate_result }) {
  const r = await pool.query(
    `INSERT INTO provision_requests (request_ip, email, project_name, user_agent, gate_result)
     VALUES (NULL,$1,$2,$3,$4) RETURNING id`,
    [email ?? null, project_name ?? null, user_agent ?? null, gate_result ?? null],
  );
  return Number(r.rows[0].id);
}
