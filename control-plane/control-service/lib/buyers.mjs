// buyers.mjs — fonte de verdade dos compradores, alimentada SO por webhook hub.la.
import { newProvisioningId } from './identity.mjs';

const norm = (s) => String(s ?? '').trim().toLowerCase();

// true = evento novo (processar); false = duplicado. Sem key → processa.
export async function recordHublaEvent(pool, idempotencyKey, type) {
  if (!idempotencyKey) return true;
  const r = await pool.query(
    'INSERT INTO hubla_events(idempotency_key, type) VALUES($1,$2) ON CONFLICT (idempotency_key) DO NOTHING RETURNING idempotency_key',
    [idempotencyKey, type ?? null],
  );
  return r.rowCount > 0;
}

export async function upsertBuyerFromEvent(pool, parsed) {
  if (!parsed || parsed.action === 'ignore' || !parsed.buyer) return null;
  const b = parsed.buyer;

  if (parsed.action === 'add') {
    const r = await pool.query(
      `INSERT INTO buyers (provisioning_id, email, nome, hubla_user_id, hubla_subscription_id, status)
       VALUES ($1,$2,$3,$4,$5,'whitelisted')
       ON CONFLICT (email) DO UPDATE SET
         status='whitelisted',
         nome=COALESCE(EXCLUDED.nome, buyers.nome),
         hubla_user_id=COALESCE(EXCLUDED.hubla_user_id, buyers.hubla_user_id),
         hubla_subscription_id=COALESCE(EXCLUDED.hubla_subscription_id, buyers.hubla_subscription_id),
         updated_at=now()
       RETURNING *`,
      [newProvisioningId(), b.email, b.nome, b.hubla_user_id, b.hubla_subscription_id],
    );
    return r.rows[0];
  }

  // remove
  const r = await pool.query(
    `UPDATE buyers SET status='canceled', updated_at=now() WHERE email=$1 RETURNING *`,
    [b.email],
  );
  return r.rows[0] || null;
}

export async function getBuyerByEmail(pool, email) {
  const r = await pool.query('SELECT * FROM buyers WHERE email=$1', [norm(email)]);
  return r.rows[0] || null;
}
