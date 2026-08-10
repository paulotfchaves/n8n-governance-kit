import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { recordRequest } from '../lib/provision-requests.mjs';
import { PLAN_LIMITS, monthlyProvisionCount, checkProvisionLimit } from '../lib/limits.mjs';
import { upsertBuyerFromEvent } from '../lib/buyers.mjs';
import { parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('limits');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL para rodar os testes de banco');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, provisions, provision_requests, hubla_events CASCADE');

  // recordRequest grava e devolve id
  const id = await recordRequest(pool, { request_ip: '1.2.3.4', email: 'a@b.com', project_name: 'Loja X', user_agent: 'jest', gate_result: 'authorized' });
  t('recordRequest devolve id numerico', Number.isInteger(id) && id > 0);
  const row = (await pool.query('SELECT * FROM provision_requests WHERE id=$1', [id])).rows[0];
  t('request_ip NAO gravado — IP fora da coleta mesmo se enviado (privacidade, Task 7)', row.request_ip === null);
  t('gate_result gravado', row.gate_result === 'authorized');

  // buyer + limites
  const buyer = await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'customer.member_added', event: { user: { email: 'lim@x.com' } } }));
  t('PLAN_LIMITS.default e ilimitado (null)', PLAN_LIMITS.default === null);

  const chk0 = await checkProvisionLimit(pool, buyer);
  t('plano default → allowed (ilimitado)', chk0.allowed === true && chk0.reason === 'ilimitado');

  t('contagem inicial = 0', (await monthlyProvisionCount(pool, buyer.provisioning_id)) === 0);
  await pool.query("INSERT INTO provisions(id, buyer_id, phases, state) VALUES('p1',$1,'[]'::jsonb,'ready')", [buyer.provisioning_id]);
  t('contagem apos 1 provisao = 1', (await monthlyProvisionCount(pool, buyer.provisioning_id)) === 1);

  // plano com limite finito
  await pool.query("UPDATE buyers SET plano='lite' WHERE provisioning_id=$1", [buyer.provisioning_id]);
  PLAN_LIMITS.lite = 1; // simula um plano limitado
  const buyerLite = (await pool.query('SELECT * FROM buyers WHERE provisioning_id=$1', [buyer.provisioning_id])).rows[0];
  const chk1 = await checkProvisionLimit(pool, buyerLite);
  t('plano lite no limite → bloqueado', chk1.allowed === false && chk1.reason === 'limite_excedido');
  t('chk reporta count e limit', chk1.count === 1 && chk1.limit === 1);
} finally {
  await pool.end();
}
done();
