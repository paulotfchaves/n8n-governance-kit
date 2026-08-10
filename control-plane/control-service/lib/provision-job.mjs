// provision-job.mjs — real wiring for background provisioning: creates/updates the row in
// `provisions`, runs the engine (provision-runner) with the real provisioner+kit-builder, and
// registers the one-time download token on completion. The Railway token lives ONLY in this
// closure — never persisted.
import { newProvisioningId } from './identity.mjs';
import { runProvision } from './provision-runner.mjs';
import { provision as realProvision } from '../../provisioner/railway-provision.mjs';
import { buildKitZip } from '../../onboarding/kit-builder.mjs';
import { registerDownload } from './downloads.mjs';
import { purgeProvisionPii } from './purge.mjs';
import { isFreeMode } from './free-mode.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT_KIT_DIR = join(HERE, '..', '..', '..', 'client-kit');
const BUILD_ROOT = join(HERE, '..', '..', '..', '_staging', 'kits'); // gitignored

const slugify = (s) => String(s || 'cliente').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 40) || 'cliente';

// Fires the job and returns the provisionId immediately. Work continues async (Railway = live process).
export function startProvisionJob(pool, { buyer, projectName, railwayToken, workspaceId, dryRun = false, smokeTested = false, ownerEmail = null, ownerPassword = null }) {
  const provisionId = newProvisioningId();
  const slug = slugify(projectName);

  const persistProvision = async (id, row) => {
    await pool.query(
      `INSERT INTO provisions (id, buyer_id, project_name, slug, phases, state)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6)
       ON CONFLICT (id) DO UPDATE SET phases=$5::jsonb, state=$6, updated_at=now()`,
      [id, row.buyer_id, row.project_name, slug, JSON.stringify(row.phases), row.state],
    );
  };

  runProvision(
    { buyer, projectName, railwayToken, workspaceId, masterSecret: process.env.MASTER_SECRET, dryRun, smokeTested: smokeTested || process.env.SMOKE_TESTED === '1', ownerEmail, ownerPassword },
    { provision: realProvision, buildKitZip, persistProvision, clientKitDir: CLIENT_KIT_DIR, buildRoot: BUILD_ROOT, provisionId, provisioningId: buyer?.provisioning_id },
  ).then(async (result) => {
    if (result?.dryRun) return;
    const token = registerDownload(result.zipPath, slug);
    await pool.query(
      `UPDATE provisions SET n8n_url=$2, kit_version=$3, download_token=$4,
         n8n_owner_email=$5, n8n_owner_password=$6, updated_at=now() WHERE id=$1`,
      [provisionId, result.n8n_url ?? null, result.identity?.kit_version ?? null, token,
        result.n8n_owner?.email ?? null, result.n8n_owner?.password ?? null],
    );
    // Full swap (password NULL): the chosen email has become the n8n login and no longer serves a
    // purpose — immediate purge in free mode. purgeProvisionPii only clears when password is NULL
    // (show-once credentials survive until age-based retention).
    if (isFreeMode()) await purgeProvisionPii(pool, provisionId);
  }).catch(() => { /* phase error was already recorded by runProvision via persistProvision */ });

  return provisionId;
}
