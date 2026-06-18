import { verifyHublaToken, parseHublaEvent } from '../lib/hubla-webhook.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('hubla-webhook');

// --- verifyHublaToken ---
t('token igual → ok', verifyHublaToken('abc123', 'abc123') === true);
t('token diferente → falha', verifyHublaToken('abc123', 'xyz789') === false);
t('tamanhos diferentes → falha', verifyHublaToken('abc', 'abcd') === false);
t('recebido vazio → falha', verifyHublaToken('', 'abc') === false);
t('esperado undefined → falha', verifyHublaToken('abc', undefined) === false);

// --- parseHublaEvent: member_added (entra) ---
const added = {
  type: 'customer.member_added',
  version: '2.0.0',
  event: {
    product: { id: 'prod_1', name: 'Equipe Invisivel' },
    subscription: { id: 'sub_9', status: 'active' },
    user: { id: 'usr_7', firstName: 'Fulano', lastName: 'Silva', email: 'Comprador@Email.com', document: '00000000000', phone: '+5511999999999' },
  },
};
const a = parseHublaEvent(added);
t('member_added → action add', a.action === 'add');
t('email normalizado (lowercase/trim)', a.buyer.email === 'comprador@email.com');
t('nome juntado', a.buyer.nome === 'Fulano Silva');
t('hubla_user_id extraido', a.buyer.hubla_user_id === 'usr_7');
t('hubla_subscription_id extraido', a.buyer.hubla_subscription_id === 'sub_9');
t('version preservada', a.version === '2.0.0');

// --- member_removed (sai) ---
const removed = { type: 'customer.member_removed', version: '2.0.0', event: { subscription: { id: 'sub_9', status: 'inactive' }, user: { email: 'comprador@email.com' } } };
t('member_removed → action remove', parseHublaEvent(removed).action === 'remove');

// --- outros eventos de saida ---
t('subscription.deactivated → remove', parseHublaEvent({ type: 'subscription.deactivated', event: { user: { email: 'x@y.com' } } }).action === 'remove');
t('invoice.refunded → remove', parseHublaEvent({ type: 'invoice.refunded', event: { user: { email: 'x@y.com' } } }).action === 'remove');

// --- payment_succeeded com payer (sem event.user) ---
const paid = { type: 'invoice.payment_succeeded', version: '2.0.0', event: { invoice: { subscriptionId: 'sub_3', payer: { id: 'usr_2', firstName: 'Ana', email: 'ana@loja.com' } } } };
const p = parseHublaEvent(paid);
t('payment_succeeded → action add', p.action === 'add');
t('payer usado quando nao ha event.user', p.buyer.email === 'ana@loja.com');
t('subscriptionId da invoice vira hubla_subscription_id', p.buyer.hubla_subscription_id === 'sub_3');

// --- evento ignorado ---
const ignored = parseHublaEvent({ type: 'subscription.renewal_enabled', event: { user: { email: 'x@y.com' } } });
t('evento nao mapeado → action ignore', ignored.action === 'ignore');

// --- sem email → buyer null ---
t('sem email → buyer null', parseHublaEvent({ type: 'customer.member_added', event: {} }).buyer === null);
done();
