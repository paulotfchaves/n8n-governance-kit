// test-password-policy.mjs — regra de senha do modo grátis.
// Roda: node control-plane/control-service/test/test-password-policy.mjs
import { isValidPassword, handleProvisionStart } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('password-policy');

t('válida: 8+, maiúscula e dígito', isValidPassword('Escolhida99') === true);
t('inválida: curta', isValidPassword('Ab1') === false);
t('inválida: sem maiúscula', isValidPassword('escolhida99') === false);
t('inválida: sem dígito', isValidPassword('EscolhidaSenha') === false);
t('inválida: vazia', isValidPassword('') === false);
t('inválida: undefined', isValidPassword(undefined) === false);

// senha ruim é barrada no handler antes de gastar qualquer recurso (modo grátis, sem gate de comprador)
{
  delete process.env.REQUIRE_PURCHASE;
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', railway_token: 'tok', owner_password: 'fraca' },
    { startBackground: () => 'nunca' },
  );
  t('senha fraca devolve 400 senha_invalida', res.status === 400 && res.body.error === 'senha_invalida');
}

// senha boa passa e chega no job
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: (a) => { started = a; return 'prov-1'; } },
  );
  t('senha válida devolve 202', res.status === 202);
  t('senha escolhida chega no job', started.ownerPassword === 'Escolhida99');
  t('email escolhido chega no job', started.ownerEmail === 'a@b.com');
}

done();
