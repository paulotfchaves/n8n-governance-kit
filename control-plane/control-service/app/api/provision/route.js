export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getPool } from '../../../lib/db.mjs';
import { handleProvisionStart } from '../../../lib/handlers.mjs';
import { startProvisionJob } from '../../../lib/provision-job.mjs';

// O body parseado vai INTEIRO para o handler, sem re-listar campos aqui. Re-listar já custou um bug:
// `owner_password` ficou de fora e a feature inteira teria ido para produção inerte, com todos os
// testes verdes (nenhum teste exercita a rota). O handler destructura só o que usa e ignora extras, e
// não sobrou nenhum campo perigoso de aceitar do body — `request_ip` saiu na Task 5, `buyer` vem do
// banco. Qualquer campo novo do handler passa a chegar sozinho.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const pool = getPool();
  const res = await handleProvisionStart(pool, body, { startBackground: (args) => startProvisionJob(pool, args) });
  return Response.json(res.body, { status: res.status });
}
