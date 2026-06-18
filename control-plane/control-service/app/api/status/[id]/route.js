export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../../lib/db.mjs';
import { handleStatus } from '../../../../lib/handlers.mjs';

export async function GET(_req, { params }) {
  const res = await handleStatus(getPool(), params.id);
  return Response.json(res.body, { status: res.status });
}
