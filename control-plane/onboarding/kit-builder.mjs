// kit-builder.mjs — assembles the configured client-kit (tokens injected) and zips it for download.
// Used by control-service after provisioning (control-plane/control-service/lib/provision-job.mjs).
// The zip stays on disk until served (one-time registry in control-service/lib/downloads.mjs).

import { cpSync, mkdirSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { writeKitConfig } from '../provisioner/wire-kit.mjs';

// Distributed set (same as install.sh) — WITHOUT squads/ (the native /n8n-ops is already the agent) or install.sh.
const KIT_ITEMS = ['.claude', '.mcp.json', 'CLAUDE.md', 'AGENTS.md', 'preferencias.json', '.gitignore', 'knowledge', 'memory', 'rules'];

// Builds {buildRoot}/kit-{jobId}.zip from clientKitDir + the 3 tokens. Returns {zipPath, sizeBytes}.
// `identity` (optional) = { provisioning_id, email, plano, control_url, update_token, kit_version }
// → bakes .equipe/identity.json + .equipe/version.json into the zip (buyer identity).
export function buildKitZip(clientKitDir, buildRoot, jobId, tokens = {}, identity = null) {
  const buildDir = join(buildRoot, `kit-${jobId}`);
  const zipPath = join(buildRoot, `kit-${jobId}.zip`);
  rmSync(buildDir, { recursive: true, force: true });
  rmSync(zipPath, { force: true });
  mkdirSync(buildRoot, { recursive: true });

  // 1. copy only the distributed set (no squads/ or install.sh — the zip is the ready-to-open kit)
  mkdirSync(buildDir, { recursive: true });
  for (const it of KIT_ITEMS) {
    const src = join(clientKitDir, it);
    if (existsSync(src)) cpSync(src, join(buildDir, it), { recursive: true });
  }
  // 2. inject tenant config into .claude/settings.local.json (N8N_URL/N8N_TOKEN/N8N_MCP_TOKEN)
  writeKitConfig(buildDir, tokens);
  // 2b. bake buyer identity into .equipe/ (provisioning_id + email + update_token)
  if (identity) {
    const equipeDir = join(buildDir, '.equipe');
    mkdirSync(equipeDir, { recursive: true });
    writeFileSync(join(equipeDir, 'identity.json'), JSON.stringify(identity, null, 2) + '\n');
    writeFileSync(join(equipeDir, 'version.json'), JSON.stringify({ kit_version: identity.kit_version || 'v1', applied_updates: [] }, null, 2) + '\n');
  }
  // 3. zip the contents (cwd = buildDir → zip without the root directory)
  execFileSync('zip', ['-r', '-q', '-X', zipPath, '.'], { cwd: buildDir });
  // 4. clean up the build, keep only the zip
  rmSync(buildDir, { recursive: true, force: true });

  return { zipPath, sizeBytes: statSync(zipPath).size };
}
