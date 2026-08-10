// test-wire.mjs — E2E for wire-kit (writes settings.local.json). No network. Run: node test-wire.mjs <tmpdir>
import { writeKitConfig } from './wire-kit.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: node test-wire.mjs <tmpdir>'); process.exit(2); }
mkdirSync(dir, { recursive: true });

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };
const read = () => JSON.parse(readFileSync(join(dir, '.claude', 'settings.local.json'), 'utf8'));

// 1. null token (stub): writes URL, leaves placeholder, signals manual
let r = writeKitConfig(dir, { n8n_url: 'https://loja.up.railway.app', n8n_token: null });
let cfg = read();
t('N8N_URL written', cfg.env.N8N_URL === 'https://loja.up.railway.app');
t('N8N_TOKEN remains placeholder', cfg.env.N8N_TOKEN === 'COLE_AQUI_A_API_KEY_DO_N8N');
t('needsManualToken = true', r.needsManualToken === true);

// 2. real token: writes the token, idempotent (preserves URL)
r = writeKitConfig(dir, { n8n_url: 'https://loja.up.railway.app', n8n_token: 'n8n_api_realkey123' });
cfg = read();
t('real N8N_TOKEN written', cfg.env.N8N_TOKEN === 'n8n_api_realkey123');
t('needsManualToken = false', r.needsManualToken === false);
t('URL preserved on merge', cfg.env.N8N_URL === 'https://loja.up.railway.app');

// 3. re-run without token does NOT erase the real token (merge preserves it)
writeKitConfig(dir, { n8n_url: 'https://loja.up.railway.app' });
t('real token preserved on re-run without token', read().env.N8N_TOKEN === 'n8n_api_realkey123');

// 4. valid JSON
t('settings.local.json is valid JSON', !!read().env);

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`}`);
process.exit(fails === 0 ? 0 : 1);
