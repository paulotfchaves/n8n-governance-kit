export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../../lib/db.mjs';
import { handleHublaWebhook } from '../../../../lib/handlers.mjs';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const res = await handleHublaWebhook(getPool(), {
    token: req.headers.get('x-hubla-token'),
    idempotencyKey: req.headers.get('x-hubla-idempotency'),
    body,
    expectedToken: process.env.HUBLA_WEBHOOK_TOKEN,
  });
  return Response.json(res.body, { status: res.status });
}
