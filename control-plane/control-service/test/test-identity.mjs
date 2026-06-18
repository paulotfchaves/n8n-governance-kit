import { newProvisioningId, deriveUpdateToken, verifyUpdateToken } from '../lib/identity.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('identity');
const SECRET = 'master-secret-de-teste-com-tamanho-suficiente-32b';

const id1 = newProvisioningId();
const id2 = newProvisioningId();
t('provisioning_id tem 26 chars (ULID)', id1.length === 26);
t('provisioning_id e unico', id1 !== id2);

const tok = deriveUpdateToken(SECRET, id1);
t('update_token e string nao-vazia', typeof tok === 'string' && tok.length > 0);
t('update_token e deterministico (mesmo id+secret)', deriveUpdateToken(SECRET, id1) === tok);
t('update_token muda com o provisioning_id', deriveUpdateToken(SECRET, id2) !== tok);
t('update_token muda com o master secret', deriveUpdateToken('outro-secret', id1) !== tok);
t('update_token e base64url (sem +/=)', !/[+/=]/.test(tok));

t('verify aceita token correto', verifyUpdateToken(SECRET, id1, tok) === true);
t('verify rejeita token errado', verifyUpdateToken(SECRET, id1, tok + 'x') === false);
t('verify rejeita id errado', verifyUpdateToken(SECRET, id2, tok) === false);
t('verify rejeita token vazio', verifyUpdateToken(SECRET, id1, '') === false);
done();
