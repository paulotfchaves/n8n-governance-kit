// test-free-mode.mjs — modo grátis dispensa comprador e não tem limite algum (infra fica na conta
// Railway do próprio usuário).
// Roda: node control-plane/control-service/test/test-free-mode.mjs
import { isFreeMode } from '../lib/free-mode.mjs';
import { handleProvisionStart, handleSolicitar } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('free-mode');

// 1. flag
delete process.env.REQUIRE_PURCHASE;
t('default é modo grátis', isFreeMode() === true);
process.env.REQUIRE_PURCHASE = '1';
t('REQUIRE_PURCHASE=1 desliga o modo grátis', isFreeMode() === false);
delete process.env.REQUIRE_PURCHASE;

// 2. provisionamento sem comprador funciona no modo grátis, sem gate de nenhum tipo
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'qualquer@pessoa.com', name: 'Loja Teste', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: (a) => { started = a; return 'prov-1'; } },
  );
  t('modo grátis aceita sem comprador', res.status === 202);
  t('buyer vai null pro job', started.buyer === null);
}

// 2b. sem IP algum reconhecível (ex.: request sem x-forwarded-for) — não há mais gate de IP,
// então o provisionamento segue normalmente.
{
  const res = await handleProvisionStart(
    {},
    { email: 'sem-ip@pessoa.com', name: 'Loja Sem IP', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: () => 'prov-2' },
  );
  t('modo grátis funciona mesmo sem IP reconhecível', res.status === 202);
}

// 3. o pré-check do painel não pode barrar no modo grátis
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
