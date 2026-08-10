// kit-builder.mjs — monta o client-kit configurado (tokens injetados) e zipa para download.
// Usado pelo control-service após o provision (control-plane/control-service/lib/provision-job.mjs).
// O zip fica em disco até ser servido (registry one-time em control-service/lib/downloads.mjs).

import { cpSync, mkdirSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { writeKitConfig } from '../provisioner/wire-kit.mjs';

// Set distribuído (igual ao install.sh) — SEM squads/ (o /n8n-ops nativo já é o agente) nem install.sh.
const KIT_ITEMS = ['.claude', '.mcp.json', 'CLAUDE.md', 'AGENTS.md', 'preferencias.json', '.gitignore', 'knowledge', 'memory', 'rules'];

// Monta {buildRoot}/kit-{jobId}.zip a partir de clientKitDir + os 3 tokens. Retorna {zipPath, sizeBytes}.
// `identity` (opcional) = { provisioning_id, email, plano, control_url, update_token, kit_version }
// → baka .equipe/identity.json + .equipe/version.json no zip (identidade do comprador).
export function buildKitZip(clientKitDir, buildRoot, jobId, tokens = {}, identity = null) {
  const buildDir = join(buildRoot, `kit-${jobId}`);
  const zipPath = join(buildRoot, `kit-${jobId}.zip`);
  rmSync(buildDir, { recursive: true, force: true });
  rmSync(zipPath, { force: true });
  mkdirSync(buildRoot, { recursive: true });

  // 1. copia só o set distribuído (sem squads/ nem install.sh — o zip é o kit pronto pra abrir)
  mkdirSync(buildDir, { recursive: true });
  for (const it of KIT_ITEMS) {
    const src = join(clientKitDir, it);
    if (existsSync(src)) cpSync(src, join(buildDir, it), { recursive: true });
  }
  // 2. injeta a config do tenant em .claude/settings.local.json (N8N_URL/N8N_TOKEN/N8N_MCP_TOKEN)
  writeKitConfig(buildDir, tokens);
  // 2b. baka a identidade do comprador em .equipe/ (provisioning_id + email + update_token)
  if (identity) {
    const equipeDir = join(buildDir, '.equipe');
    mkdirSync(equipeDir, { recursive: true });
    writeFileSync(join(equipeDir, 'identity.json'), JSON.stringify(identity, null, 2) + '\n');
    writeFileSync(join(equipeDir, 'version.json'), JSON.stringify({ kit_version: identity.kit_version || 'v1', applied_updates: [] }, null, 2) + '\n');
  }
  // 3. zipa o conteúdo (cwd = buildDir → zip sem o diretório-raiz)
  execFileSync('zip', ['-r', '-q', '-X', zipPath, '.'], { cwd: buildDir });
  // 4. limpa o build, mantém só o zip
  rmSync(buildDir, { recursive: true, force: true });

  return { zipPath, sizeBytes: statSync(zipPath).size };
}
