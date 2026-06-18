import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from '../lib/buyers.mjs';
import { parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('buyers');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('defina TEST_DATABASE_URL para rodar os testes de banco');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, hubla_events CASCADE');

  // idempotencia
  t('1o evento e novo', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === true);
  t('mesmo idempotency-key e duplicado', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === false);
  t('sem key → processa (true)', (await recordHublaEvent(pool, '', 'x')) === true);

  // add cria buyer whitelisted com provisioning_id
  const added = parseHublaEvent({
    type: 'customer.member_added', version: '2.0.0',
    event: { subscription: { id: 'sub_1', status: 'active' }, user: { firstName: 'Ana', email: 'ANA@Loja.com', id: 'u1' } },
  });
  const b1 = await upsertBuyerFromEvent(pool, added);
  t('add cria buyer', b1 && b1.email === 'ana@loja.com');
  t('add → status whitelisted', b1.status === 'whitelisted');
  t('add gera provisioning_id', typeof b1.provisioning_id === 'string' && b1.provisioning_id.length === 26);
  t('plano default', b1.plano === 'default');

  // re-add (conflito) preserva provisioning_id
  const b1b = await upsertBuyerFromEvent(pool, added);
  t('re-add preserva provisioning_id', b1b.provisioning_id === b1.provisioning_id);

  // remove → canceled
  const removed = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'ana@loja.com' } } });
  const b2 = await upsertBuyerFromEvent(pool, removed);
  t('remove → status canceled', b2.status === 'canceled');
  t('remove preserva provisioning_id', b2.provisioning_id === b1.provisioning_id);

  // remove de email desconhecido → null
  const unknown = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'naoexiste@x.com' } } });
  t('remove de desconhecido → null', (await upsertBuyerFromEvent(pool, unknown)) === null);

  // ignore → null
  t('action ignore → null', (await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'ana@loja.com' } } }))) === null);

  // getByEmail
  t('getBuyerByEmail acha', (await getBuyerByEmail(pool, 'ana@loja.com')).email === 'ana@loja.com');
  t('getBuyerByEmail normaliza', (await getBuyerByEmail(pool, '  ANA@LOJA.COM ')) !== null);
  t('getBuyerByEmail inexistente → null', (await getBuyerByEmail(pool, 'nope@x.com')) === null);
} finally {
  await pool.end();
}
done();
