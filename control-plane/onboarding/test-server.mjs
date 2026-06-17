// test-server.mjs — E2E do onboarding (gate + roteamento + fluxo de provisão dry-run). Sem rede externa.
import { createOnboardingServer } from './server.mjs';

process.env.SUBSCRIBER_EMAILS = 'assinante@example.com'; // allowlist via env (worker-safe)
const srv = createOnboardingServer();
await new Promise((r) => srv.listen(0, r));
const base = `http://localhost:${srv.address().port}`;

let fails = 0;
const t = (name, cond) => { if (!cond) fails++; console.log(`${cond ? '✅ PASS' : '❌ FAIL'}  ${name}`); };
const post = (b) => fetch(base + '/provision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

// 1. serve o HTML
const home = await fetch(base + '/');
t('GET / serve o formulário HTML', home.status === 200 && (await home.text()).includes('Criar meu n8n'));

// 2. não-assinante é bloqueado pelo gate
const r403 = await post({ email: 'intruso@x.com', name: 'X', dry_run: true });
const b403 = await r403.json();
t('não-assinante → 403', r403.status === 403);
t('motivo do 403 é nao_assinante', b403.reason === 'nao_assinante');

// 3. assinante sem nome → 400
const r400 = await post({ email: 'assinante@example.com', dry_run: true });
t('assinante sem campos → 400', r400.status === 400);

// 4. assinante OK → 202 + job_id, e poll chega a ready (dry-run, sem token)
const r202 = await post({ email: 'ASSINANTE@example.com', name: 'Minha Loja', dry_run: true });
const b202 = await r202.json();
t('assinante válido → 202 com job_id', r202.status === 202 && !!b202.job_id);

let final = null;
for (let i = 0; i < 20 && !final; i++) {
  await new Promise((r) => setTimeout(r, 150));
  const d = await (await fetch(base + '/status/' + b202.job_id)).json();
  if (d.status === 'ready' || d.status === 'error') final = d;
}
t('job chega a ready (dry-run)', final && final.status === 'ready');
t('ready marca dry_run=true', final && final.dry_run === true);

// 5. entrega: download_url presente + serve um .zip + one-time (2ª vez 404)
t('ready tem download_url', final && typeof final.download_url === 'string' && final.download_url.startsWith('/download/'));
const dl = await fetch(base + final.download_url);
const blob = await dl.arrayBuffer();
t('download serve application/zip', dl.status === 200 && (dl.headers.get('content-type') || '').includes('zip'));
t('zip não-vazio (PK header)', blob.byteLength > 100 && new Uint8Array(blob)[0] === 0x50 && new Uint8Array(blob)[1] === 0x4b);
t('download é one-time (2ª vez 404)', (await fetch(base + final.download_url)).status === 404);

// 6. status de job inexistente → 404
t('status de job inexistente → 404', (await fetch(base + '/status/nao_existe')).status === 404);

srv.close();
console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`}`);
process.exit(fails === 0 ? 0 : 1);
