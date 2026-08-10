export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../lib/db.mjs';
import { handleProvisionStart } from '../../../lib/handlers.mjs';
import { startProvisionJob } from '../../../lib/provision-job.mjs';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const pool = getPool();
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;
  const res = await handleProvisionStart(
    pool,
    { email: body.email, name: body.name, railway_token: body.railway_token, workspace_id: body.workspace_id, dry_run: body.dry_run, request_ip: ip },
    { startBackground: (args) => startProvisionJob(pool, args) },
  );
  return Response.json(res.body, { status: res.status });
}
