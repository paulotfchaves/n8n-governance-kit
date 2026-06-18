// hubla-webhook.mjs — verificacao do x-hubla-token + parsing do envelope v2.
// Contrato confirmado nas docs v2 (hubla.gitbook.io). Eventos enumerados abaixo.
import { timingSafeEqual } from 'node:crypto';

export const ADD_EVENTS = new Set(['customer.member_added', 'invoice.payment_succeeded']);
export const REMOVE_EVENTS = new Set([
  'customer.member_removed',
  'subscription.deactivated',
  'invoice.refunded',
  'invoice.payment_failed',
]);

export function verifyHublaToken(received, expected) {
  if (!received || !expected) return false;
  const a = Buffer.from(String(received));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function parseHublaEvent(body) {
  const type = body?.type ?? null;
  const version = body?.version ?? null;
  const ev = body?.event ?? {};
  const user = ev.user || ev.invoice?.payer || {};
  const sub = ev.subscription || {};

  const email = user.email ? norm(user.email) : null;
  const buyer = email
    ? {
        email,
        nome: [user.firstName, user.lastName].filter(Boolean).join(' ') || null,
        hubla_user_id: user.id || null,
        hubla_subscription_id: sub.id || ev.invoice?.subscriptionId || null,
      }
    : null;

  const action = ADD_EVENTS.has(type) ? 'add' : REMOVE_EVENTS.has(type) ? 'remove' : 'ignore';
  return { type, version, action, buyer };
}
