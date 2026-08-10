// test-password-policy.mjs — password and email rules for free mode, plus the structural guarantee
// that the HTTP route does not re-list body fields manually.
// Run: node control-plane/control-service/test/test-password-policy.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isValidPassword, handleProvisionStart } from '../lib/handlers.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('password-policy');

t('valid: 8+, uppercase and digit', isValidPassword('Escolhida99') === true);
t('invalid: too short', isValidPassword('Ab1') === false);
t('invalid: no uppercase', isValidPassword('escolhida99') === false);
t('invalid: no digit', isValidPassword('EscolhidaSenha') === false);
t('invalid: empty', isValidPassword('') === false);
t('invalid: undefined', isValidPassword(undefined) === false);

// ceiling of 64 = MAX_LENGTH from n8n's password.schema (@n8n/api-types). Above that n8n itself
// would reject PATCH /me/password around minute ~12 of provisioning.
{
  const noLimite = 'A1' + 'x'.repeat(62);    // exactly 64 → passes
  const estourando = 'A1' + 'x'.repeat(63);  // 65 → rejected
  t('valid: exactly 64 characters', noLimite.length === 64 && isValidPassword(noLimite) === true);
  t('invalid: 65 characters exceeds n8n ceiling', estourando.length === 65 && isValidPassword(estourando) === false);
}

// weak password is rejected in the handler before consuming any resource (free mode, no buyer gate)
{
  delete process.env.REQUIRE_PURCHASE;
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', railway_token: 'tok', owner_password: 'fraca' },
    { startBackground: () => 'nunca' },
  );
  t('weak password returns 400 senha_invalida', res.status === 400 && res.body.error === 'senha_invalida');
}

// strong password passes and reaches the job
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: (a) => { started = a; return 'prov-1'; } },
  );
  t('valid password returns 202', res.status === 202);
  t('chosen password reaches the job', started.ownerPassword === 'Escolhida99');
  t('chosen email reaches the job', started.ownerEmail === 'a@b.com');
}

// email: the value becomes the n8n login, which validates with zod `.email()` — without a TLD
// separated by a dot, rejection would only appear inside the provisioning, ~12 minutes after submit.
{
  const gate = async (email) => await handleProvisionStart(
    {},
    { email, name: 'X', railway_token: 'tok', owner_password: 'Escolhida99' },
    { startBackground: () => 'prov-x' },
  );
  t('normal email passes', (await gate('joao.silva@empresa.com.br')).status === 202);
  t('email without TLD (a@b) is rejected at the gate', (await gate('a@b')).status === 400 && (await gate('a@b')).body.error === 'email_invalido');
  t('email with trailing dot (x@y.) is rejected at the gate', (await gate('x@y.')).status === 400);
  t('email without @ is rejected at the gate', (await gate('joao.empresa.com')).status === 400);
  // cases the old gate (`/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/`) let through but n8n's zod rejects —
  // each one caused a silent failure at minute ~12.
  t('email with accented local-part is rejected at the gate', (await gate('joão@empresa.com')).status === 400);
  t('email with leading dot is rejected at the gate', (await gate('.joao@empresa.com')).status === 400);
  t('email with consecutive dots is rejected at the gate', (await gate('joao..silva@empresa.com')).status === 400);
  t('email with hyphen-leading domain is rejected at the gate', (await gate('joao@-empresa.com')).status === 400);
}

// dry_run does not provision anything and never reaches the identity swap — must not require a password.
{
  let started = null;
  const res = await handleProvisionStart(
    {},
    { email: 'a@b.com', name: 'X', dry_run: true },
    { startBackground: (a) => { started = a; return 'prov-dry'; } },
  );
  t('dry_run without password returns 202', res.status === 202);
  t('dry_run reaches the job as dryRun', started.dryRun === true);
}

// Structural regression: the HTTP route is not exercised by any test, and it was exactly there that
// `owner_password` was dropped from the manually assembled object — the feature would have shipped
// inert to production with all tests green. As long as the route forwards the entire body, no new
// field can be forgotten.
{
  const src = readFileSync(fileURLToPath(new URL('../app/api/provision/route.js', import.meta.url)), 'utf8');
  t('route forwards the entire body to the handler', /handleProvisionStart\(\s*pool\s*,\s*body\s*,/.test(src));
  t('route does not re-list body fields manually', !/handleProvisionStart\([\s\S]{0,120}\{\s*email\s*:/.test(src));
}

done();
