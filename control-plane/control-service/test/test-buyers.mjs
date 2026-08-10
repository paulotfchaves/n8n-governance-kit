import pg from 'pg';
import { runMigrations } from '../lib/db.mjs';
import { recordHublaEvent, upsertBuyerFromEvent, getBuyerByEmail } from '../lib/buyers.mjs';
import { parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done, skip } = makeRunner('buyers');
const url = process.env.TEST_DATABASE_URL;
if (!url) skip('set TEST_DATABASE_URL to run the database tests');

const pool = new pg.Pool({ connectionString: url });
try {
  await runMigrations(pool);
  await pool.query('TRUNCATE buyers, hubla_events CASCADE');

  // idempotency
  t('1st event is new', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === true);
  t('same idempotency-key is duplicate', (await recordHublaEvent(pool, 'idem-1', 'customer.member_added')) === false);
  t('no key → processes (true)', (await recordHublaEvent(pool, '', 'x')) === true);

  // add creates whitelisted buyer with provisioning_id
  const added = parseHublaEvent({
    type: 'customer.member_added', version: '2.0.0',
    event: { subscription: { id: 'sub_1', status: 'active' }, user: { firstName: 'Ana', email: 'ANA@Loja.com', id: 'u1' } },
  });
  const b1 = await upsertBuyerFromEvent(pool, added);
  t('add creates buyer', b1 && b1.email === 'ana@loja.com');
  t('add → status whitelisted', b1.status === 'whitelisted');
  t('add generates provisioning_id', typeof b1.provisioning_id === 'string' && b1.provisioning_id.length === 26);
  t('default plan', b1.plano === 'default');

  // re-add (conflict) preserves provisioning_id
  const b1b = await upsertBuyerFromEvent(pool, added);
  t('re-add preserves provisioning_id', b1b.provisioning_id === b1.provisioning_id);

  // remove → canceled
  const removed = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'ana@loja.com' } } });
  const b2 = await upsertBuyerFromEvent(pool, removed);
  t('remove → status canceled', b2.status === 'canceled');
  t('remove preserves provisioning_id', b2.provisioning_id === b1.provisioning_id);

  // remove of unknown email → null
  const unknown = parseHublaEvent({ type: 'customer.member_removed', event: { user: { email: 'naoexiste@x.com' } } });
  t('remove of unknown → null', (await upsertBuyerFromEvent(pool, unknown)) === null);

  // ignore → null
  t('action ignore → null', (await upsertBuyerFromEvent(pool, parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'ana@loja.com' } } }))) === null);

  // getByEmail
  t('getBuyerByEmail finds', (await getBuyerByEmail(pool, 'ana@loja.com')).email === 'ana@loja.com');
  t('getBuyerByEmail normalizes', (await getBuyerByEmail(pool, '  ANA@LOJA.COM ')) !== null);
  t('getBuyerByEmail unknown → null', (await getBuyerByEmail(pool, 'nope@x.com')) === null);
} finally {
  await pool.end();
}
done();
