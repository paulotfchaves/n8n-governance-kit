// test-free-mode.mjs — free mode waives the buyer requirement and has no limits (infrastructure
// runs on the user's own Railway account).
// Run: node control-plane/control-service/test/test-free-mode.mjs
import { isFreeMode } from '../lib/free-mode.mjs';
import { handleProvisionStart, handleSolicitar } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('free-mode');

// 1. flag
delete process.env.REQUIRE_PURCHASE;
t('default is free mode', isFreeMode() === true);
process.env.REQUIRE_PURCHASE = '1';
t('REQUIRE_PURCHASE=1 disables free mode', isFreeMode() === false);
delete process.env.REQUIRE_PURCHASE;

// 2. provisioning without a buyer works in free mode, with no gate of any kind
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'qualquer@pessoa.com', name: 'Loja Teste', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: (a) => { started = a; return 'prov-1'; } },
  );
  t('free mode accepts without a buyer', res.status === 202);
  t('buyer is passed as null to the job', started.buyer === null);
}

// 2b. no recognizable IP (e.g. request without x-forwarded-for) — there is no IP gate anymore,
// so provisioning proceeds normally.
{
  const res = await handleProvisionStart(
    {},
    { email: 'sem-ip@pessoa.com', name: 'Loja Sem IP', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: () => 'prov-2' },
  );
  t('free mode works even without a recognizable IP', res.status === 202);
}

// 3. the UI pre-check must not block in free mode
// (app/page.js calls /api/solicitar BEFORE /api/provision; a 403 there would kill the form)
{
  const recorded = [];
  const res = await handleSolicitar(
    {},
    { request_ip: '7.7.7.7', email: 'ninguem@lugar.com', project_name: 'X', user_agent: 'ua' },
    { getBuyer: async () => null, record: async (_pool, r) => { recorded.push(r); } },
  );
  t('solicitar authorizes without a buyer in free mode', res.status === 200 && res.body.authorized === true);
  t('solicitar returns provisioning_id in free mode', typeof res.body.provisioning_id === 'string' && res.body.provisioning_id.length > 0);
  t('attempt is still recorded', recorded.length === 1 && recorded[0].gate_result === 'free_mode');
}

done();
