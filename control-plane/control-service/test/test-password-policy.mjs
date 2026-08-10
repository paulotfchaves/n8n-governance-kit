// test-password-policy.mjs — regra de senha e de e-mail do modo grátis, mais a garantia estrutural de
// que a rota HTTP não volta a re-listar campos do body à mão.
// Roda: node control-plane/control-service/test/test-password-policy.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isValidPassword, handleProvisionStart } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('password-policy');

t('válida: 8+, maiúscula e dígito', isValidPassword('Escolhida99') === true);
t('inválida: curta', isValidPassword('Ab1') === false);
t('inválida: sem maiúscula', isValidPassword('escolhida99') === false);
t('inválida: sem dígito', isValidPassword('EscolhidaSenha') === false);
t('inválida: vazia', isValidPassword('') === false);
t('inválida: undefined', isValidPassword(undefined) === false);

// teto de 64 = MAX_LENGTH do password.schema do n8n (@n8n/api-types). Acima disso o próprio n8n
// rejeitaria o PATCH /me/password lá no minuto ~12 do provisionamento.
{
  const noLimite = 'A1' + 'x'.repeat(62);    // 64 exatos → passa
  const estourando = 'A1' + 'x'.repeat(63);  // 65 → recusada
  t('válida: exatamente 64 caracteres', noLimite.length === 64 && isValidPassword(noLimite) === true);
  t('inválida: 65 caracteres estoura o teto do n8n', estourando.length === 65 && isValidPassword(estourando) === false);
}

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

// e-mail: o valor vira o login do n8n, que valida com zod `.email()` — sem TLD separado por ponto a
// rejeição só apareceria dentro do provisionamento, ~12 minutos depois do submit.
{
  const gate = async (email) => await handleProvisionStart(
    {},
    { email, name: 'X', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: () => 'prov-x' },
  );
  t('email normal passa', (await gate('joao.silva@empresa.com.br')).status === 202);
  t('email sem TLD (a@b) é barrado no portão', (await gate('a@b')).status === 400 && (await gate('a@b')).body.error === 'email_invalido');
  t('email com ponto solto (x@y.) é barrado no portão', (await gate('x@y.')).status === 400);
  t('email sem arroba é barrado no portão', (await gate('joao.empresa.com')).status === 400);
  // casos que o portão antigo (`/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/`) deixava passar e o zod do n8n
  // rejeita — cada um deles virava degradação silenciosa no minuto ~12.
  t('email com acento no local-part é barrado no portão', (await gate('joão@empresa.com')).status === 400);
  t('email com ponto inicial é barrado no portão', (await gate('.joao@empresa.com')).status === 400);
  t('email com pontos consecutivos é barrado no portão', (await gate('joao..silva@empresa.com')).status === 400);
  t('email com domínio começando em hífen é barrado no portão', (await gate('joao@-empresa.com')).status === 400);
}

// dry_run não provisiona nada e nunca chega na troca de identidade — não pode exigir senha.
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', dry_run: true },
    { startBackground: (a) => { started = a; return 'prov-dry'; } },
  );
  t('dry_run sem senha devolve 202', res.status === 202);
  t('dry_run chega no job como dryRun', started.dryRun === true);
}

// Regressão estrutural: a rota HTTP não é exercitada por teste nenhum, e foi exatamente ali que
// `owner_password` sumiu do objeto montado à mão — a feature teria ido inerte para produção com todos
// os testes verdes. Enquanto a rota repassar o body inteiro, nenhum campo novo pode ser esquecido.
{
  const src = readFileSync(fileURLToPath(new URL('../app/api/provision/route.js', import.meta.url)), 'utf8');
  t('rota repassa o body inteiro ao handler', /handleProvisionStart\(\s*pool\s*,\s*body\s*,/.test(src));
  t('rota não re-lista campos do body à mão', !/handleProvisionStart\([\s\S]{0,120}\{\s*email\s*:/.test(src));
}

done();
