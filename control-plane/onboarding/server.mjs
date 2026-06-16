// server.mjs — onboarding do leigo (Node HTTP). Serve index.html + /provision + /status.
// Escolha de design: servidor Node (não Cloudflare Worker puro) porque:
//   - a provisão demora minutos (deploy n8n) → não cabe no time-limit de um Worker;
//   - o token Railway fica SÓ em memória (in-flight), nunca persistido em KV/DB;
//   - allowlist.txt é legível (em CF Worker não seria → lá usaríamos env SUBSCRIBER_EMAILS).
// Para escala (muitos clientes), a topologia vira: Worker (gate+enqueue) + motor como serviço
// separado — igual ao genio. Aqui é o caminho simples e seguro para começar.

import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { checkSubscriber, parseEmails, loadAllowlistFromFile, auditLine } from './subscriber-gate.mjs';
import { provision } from '../provisioner/railway-provision.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const jobs = new Map(); // job_id → { status, n8n_url?, error? }  — TOKEN NUNCA entra aqui
let seq = 0;

const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const readBody = async (req) => { let d = ''; for await (const c of req) d += c; try { return JSON.parse(d || '{}'); } catch { return {}; } };
const getAllowlist = (env) => (env.SUBSCRIBER_EMAILS ? parseEmails(env.SUBSCRIBER_EMAILS) : loadAllowlistFromFile(join(HERE, 'allowlist.txt')));

async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(readFileSync(join(HERE, 'index.html'), 'utf8'));
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/status/')) {
    const id = url.pathname.split('/').pop();
    const job = jobs.get(id);
    return json(res, job ? 200 : 404, job || { error: 'job_nao_encontrado' });
  }

  if (req.method === 'POST' && url.pathname === '/provision') {
    const { email, name, railway_token, workspace_id, dry_run } = await readBody(req);
    const gate = checkSubscriber(email, await getAllowlist(process.env)); // GATE de assinante
    console.log('[gate]', auditLine(gate, new Date().toISOString()));      // audit (sem token)
    if (!gate.authorized) return json(res, 403, { error: 'nao_autorizado', reason: gate.reason });
    if (!name || (!dry_run && !railway_token)) return json(res, 400, { error: 'faltam_campos', need: ['name', 'railway_token'] });

    const id = `job_${++seq}`;
    jobs.set(id, { status: 'requested' });
    // provisão em background; token só nesta closure, nunca em jobs/log/disco
    (async () => {
      try {
        jobs.set(id, { status: 'provisioning' });
        const r = await provision({
          token: railway_token, name, workspaceId: workspace_id,
          dryRun: !!dry_run, smokeTested: process.env.SMOKE_TESTED === '1', log: () => {},
        });
        jobs.set(id, { status: 'ready', n8n_url: r.n8n_url || null, dry_run: !!r.dryRun });
      } catch (e) { jobs.set(id, { status: 'error', error: e.message }); }
    })();
    return json(res, 202, { job_id: id, status: 'requested' });
  }

  json(res, 404, { error: 'rota_desconhecida' });
}

export function createOnboardingServer() { return http.createServer(handler); }

if (import.meta.url === `file://${process.argv[1]}`) {
  const PORT = process.env.PORT || 8787;
  createOnboardingServer().listen(PORT, () => console.log(`onboarding em http://localhost:${PORT}`));
}
