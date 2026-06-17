// wire-kit.mjs — ponte B5: pega o resultado da provisão e configura o client-kit do leigo,
// escrevendo N8N_URL/N8N_TOKEN em .claude/settings.local.json (sem o leigo editar à mão).
// Idempotente (merge, não sobrescreve outras chaves). Fail-safe se o n8n_token ainda for null (stub):
// mantém placeholder + sinaliza needsManualToken (passo /settings/api documentado no install).

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const PLACEHOLDER = 'COLE_AQUI_A_API_KEY_DO_N8N';

export function writeKitConfig(targetDir, { n8n_url, n8n_token, n8n_mcp_token } = {}) {
  if (!targetDir) throw new Error('targetDir obrigatório');
  const localPath = join(targetDir, '.claude', 'settings.local.json');
  mkdirSync(dirname(localPath), { recursive: true });

  let cfg = {};
  if (existsSync(localPath)) { try { cfg = JSON.parse(readFileSync(localPath, 'utf8')); } catch { cfg = {}; } }
  cfg.$comment = 'Gerado pelo provisionamento. NÃO versione (segredo). N8N_TOKEN é a API key do n8n, NÃO o token da Railway.';
  cfg.env = cfg.env || {};
  if (n8n_url) cfg.env.N8N_URL = n8n_url;
  // só sobrescreve o token se veio um real; senão preserva o que já existe (ou põe placeholder)
  if (n8n_token) cfg.env.N8N_TOKEN = n8n_token;
  else if (!cfg.env.N8N_TOKEN) cfg.env.N8N_TOKEN = PLACEHOLDER;
  if (n8n_mcp_token) cfg.env.N8N_MCP_TOKEN = n8n_mcp_token;        // n8n-native (/mcp-server/http)
  else if (!cfg.env.N8N_MCP_TOKEN) cfg.env.N8N_MCP_TOKEN = PLACEHOLDER;

  writeFileSync(localPath, JSON.stringify(cfg, null, 2) + '\n');
  const needsManualToken = !cfg.env.N8N_TOKEN || cfg.env.N8N_TOKEN === PLACEHOLDER;
  return { localPath, n8nUrlSet: !!n8n_url, needsManualToken };
}

// CLI: node wire-kit.mjs --dir <targetDir> --url <n8n_url>   (token via env N8N_TOKEN, nunca argv)
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2); const g = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const r = writeKitConfig(g('--dir'), { n8n_url: g('--url'), n8n_token: process.env.N8N_TOKEN });
  console.log(JSON.stringify(r));
  if (r.needsManualToken) console.log('→ N8N_TOKEN ainda manual: gere em <N8N_URL>/settings/api e cole, depois rode .claude/hooks/n8n-check.sh');
}
