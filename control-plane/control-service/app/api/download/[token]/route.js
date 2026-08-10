export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { consumeDownload } from '../../../../lib/downloads.mjs';
import { getPool } from '../../../../lib/db.mjs';
import { readFile, rm } from 'node:fs/promises';

export async function GET(_req, { params }) {
  const d = consumeDownload(params.token);
  if (!d) return Response.json({ error: 'download_invalido_ou_expirado' }, { status: 404 });
  // clear the token in the database → /status stops offering an already-consumed download (best-effort)
  getPool().query('UPDATE provisions SET download_token=NULL WHERE download_token=$1', [params.token]).catch(() => {});
  let buf;
  try {
    buf = await readFile(d.zipPath);
  } catch {
    return Response.json({ error: 'arquivo_indisponivel' }, { status: 404 });
  }
  rm(d.zipPath, { force: true }).catch(() => {}); // best-effort: zip is single-use
  return new Response(buf, {
    status: 200,
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${d.filename}"`,
    },
  });
}
