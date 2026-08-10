// test-free-mode.mjs — modo grátis dispensa comprador e limita por IP.
// Roda: node control-plane/control-service/test/test-free-mode.mjs
import { isFreeMode, checkIpLimit, FREE_MONTHLY_LIMIT_PER_IP } from '../lib/free-mode.mjs';
import { handleProvisionStart, handleSolicitar } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('free-mode');

// 1. flag
delete process.env.REQUIRE_PURCHASE;
t('default é modo grátis', isFreeMode() === true);
process.env.REQUIRE_PURCHASE = '1';
t('REQUIRE_PURCHASE=1 desliga o modo grátis', isFreeMode() === false);
delete process.env.REQUIRE_PURCHASE;

// 2. limite por IP
const poolWith = (n) => ({ query: async () => ({ rows: [{ n }] }) });
t('abaixo do limite permite', (await checkIpLimit(poolWith(FREE_MONTHLY_LIMIT_PER_IP - 1), '1.2.3.4')).allowed === true);
t('no limite bloqueia', (await checkIpLimit(poolWith(FREE_MONTHLY_LIMIT_PER_IP), '1.2.3.4')).allowed === false);
t('sem IP bloqueia', (await checkIpLimit(poolWith(0), null)).allowed === false);

// 3. provisionamento sem comprador funciona no modo grátis
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'qualquer@pessoa.com', name: 'Loja Teste', railway_token: 'tok', request_ip: '9.9.9.9' },
    {
      startBackground: (a) => { started = a; return 'prov-1'; },
      checkIpLimit: async () => ({ allowed: true, count: 0, limit: FREE_MONTHLY_LIMIT_PER_IP }),
    },
  );
  t('modo grátis aceita sem comprador', res.status === 202);
  t('buyer vai null pro job', started.buyer === null);
  t('IP é repassado ao job', started.requestIp === '9.9.9.9');
}

// 4. limite estourado devolve 429
{
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', railway_token: 'tok', request_ip: '9.9.9.9' },
    { startBackground: () => 'x', checkIpLimit: async () => ({ allowed: false, count: 2, limit: 2 }) },
  );
  t('limite por IP devolve 429', res.status === 429);
}

// 5. o pré-check do painel não pode barrar no modo grátis
// (app/page.js:214 chama /api/solicitar ANTES de /api/provision; se ele der 403 o formulário morre)
{
  const recorded = [];
  const res = await handleSolicitar(
    {},
    { request_ip: '7.7.7.7', email: 'ninguem@lugar.com', project_name: 'X', user_agent: 'ua' },
    { getBuyer: async () => null, record: async (_pool, r) => { recorded.push(r); } },
  );
  t('solicitar autoriza sem comprador no modo grátis', res.status === 200 && res.body.authorized === true);
  t('solicitar devolve provisioning_id no modo grátis', typeof res.body.provisioning_id === 'string' && res.body.provisioning_id.length > 0);
  t('tentativa continua sendo registrada', recorded.length === 1 && recorded[0].gate_result === 'free_mode');
}

done();
