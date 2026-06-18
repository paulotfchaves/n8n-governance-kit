export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../lib/db.mjs';
import { handleAtualizar } from '../../../lib/handlers.mjs';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const auth = req.headers.get('authorization') || '';
  const updateToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const res = await handleAtualizar(getPool(), {
    provisioningId: body.provisioning_id,
    updateToken,
    masterSecret: process.env.MASTER_SECRET,
    currentVersion: body.current_version,
  });
  return Response.json(res.body, { status: res.status });
}
