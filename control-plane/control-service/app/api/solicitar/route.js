export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../lib/db.mjs';
import { handleSolicitar } from '../../../lib/handlers.mjs';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;
  const res = await handleSolicitar(getPool(), {
    request_ip: ip,
    email: body.email,
    project_name: body.name || body.project_name || null,
    user_agent: req.headers.get('user-agent'),
  });
  return Response.json(res.body, { status: res.status });
}
