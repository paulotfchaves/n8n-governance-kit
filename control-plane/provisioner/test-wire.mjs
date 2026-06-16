// test-wire.mjs — E2E do wire-kit (escreve settings.local.json). Sem rede. Roda: node test-wire.mjs <tmpdir>
import { writeKitConfig } from './wire-kit.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('uso: node test-wire.mjs <tmpdir>'); process.exit(2); }
mkdirSync(dir, { recursive: true });

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };
const read = () => JSON.parse(readFileSync(join(dir, '.claude', 'settings.local.json'), 'utf8'));

// 1. token null (stub): grava URL, deixa placeholder, sinaliza manual
let r = writeKitConfig(dir, { n8n_url: 'https://loja.up.railway.app', n8n_token: null });
let cfg = read();
t('N8N_URL gravado', cfg.env.N8N_URL === 'https://loja.up.railway.app');
t('N8N_TOKEN fica placeholder', cfg.env.N8N_TOKEN === 'COLE_AQUI_A_API_KEY_DO_N8N');
t('needsManualToken = true', r.needsManualToken === true);

// 2. token real: grava o token, idempotente (preserva URL)
r = writeKitConfig(dir, { n8n_url: 'https://loja.up.railway.app', n8n_token: 'n8n_api_realkey123' });
cfg = read();
t('N8N_TOKEN real gravado', cfg.env.N8N_TOKEN === 'n8n_api_realkey123');
t('needsManualToken = false', r.needsManualToken === false);
t('URL preservada no merge', cfg.env.N8N_URL === 'https://loja.up.railway.app');

// 3. re-run sem token NÃO apaga o token real (merge preserva)
writeKitConfig(dir, { n8n_url: 'https://loja.up.railway.app' });
t('token real preservado em re-run sem token', read().env.N8N_TOKEN === 'n8n_api_realkey123');

// 4. JSON válido
t('settings.local.json é JSON válido', !!read().env);

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`}`);
process.exit(fails === 0 ? 0 : 1);
