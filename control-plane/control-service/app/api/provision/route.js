export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../lib/db.mjs';
import { handleProvisionStart } from '../../../lib/handlers.mjs';
import { startProvisionJob } from '../../../lib/provision-job.mjs';

// The parsed body is forwarded WHOLE to the handler — no field re-listing here. Re-listing caused a bug:
// `owner_password` was left out and the entire feature would have shipped inert to production, with all
// tests green (no test exercises the route directly). The handler destructures only what it uses and
// ignores extras; no dangerous field remains to accept from the body — `request_ip` was removed in Task 5,
// `buyer` comes from the database. Any new field added to the handler will arrive automatically.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const pool = getPool();
  const res = await handleProvisionStart(pool, body, { startBackground: (args) => startProvisionJob(pool, args) });
  return Response.json(res.body, { status: res.status });
}
