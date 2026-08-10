// provision-runner.mjs — orchestrates PHASED provisioning: connects railway-provision to the
// phase state machine, persists state, and bakes the buyer's identity into the kit. Dependencies
// (provision, buildKitZip, persistProvision) are injectable → testable without Railway/DB.
// The Railway token is NEVER persisted.
import { newState, markPhase } from './provision-state.mjs';
import { newProvisioningId, deriveUpdateToken } from './identity.mjs';

export async function runProvision(args, deps) {
  const {
    buyer = null, projectName, railwayToken, workspaceId,
    masterSecret, kitVersion = 'v1', dryRun = false, smokeTested = false,
    controlUrl = process.env.CONTROL_URL || null,
    ownerEmail = null, ownerPassword = null,
  } = args;
  const {
    provision, buildKitZip, persistProvision = async () => {},
    clientKitDir, buildRoot,
    // TWO distinct ids on purpose:
    //   provisioningId = BUYER id (goes into identity.json, base of the HKDF update_token)
    //   provisionId    = JOB/provision id (primary key of the provisions table, zip file name)
    provisioningId = newProvisioningId(),
    provisionId = newProvisioningId(),
  } = deps;

  const state = newState();
  const persist = () => persistProvision(provisionId, {
    buyer_id: buyer?.provisioning_id ?? null,
    project_name: projectName ?? null,
    phases: state.phases,
    state: state.state,
  });

  markPhase(state, 'solicitacao', 'done');
  await persist();

  // onPhase connects provision()'s internal steps to the phase state machine (persists best-effort)
  const onPhase = (name, status, err) => { markPhase(state, name, status, err); void persist(); };

  let r;
  try {
    // real log (not a no-op): this is how identity-swap failures reach the platform log.
    // With `() => {}` the line only existed when running the provisioner via CLI, and in production
    // the user received the generated alias+password with no explanation, and the operator never knew.
    r = await provision({ token: railwayToken, name: projectName, workspaceId, dryRun, smokeTested, ownerEmail, ownerPassword, onPhase, log: (m) => console.log(`[provision ${provisionId}] ${m}`) });
  } catch (err) {
    markPhase(state, state.current_phase || 'infra', 'error', err.message);
    await persist();
    throw err;
  }

  if (dryRun) { await persist(); return { dryRun: true, provisionId, state }; }

  // kit phase: derive the update_token, bake the identity and zip
  markPhase(state, 'kit', 'running');
  await persist();
  const identity = {
    provisioning_id: provisioningId,
    email: buyer?.email ?? null,
    plano: buyer?.plano ?? 'default',
    control_url: controlUrl,
    update_token: deriveUpdateToken(masterSecret, provisioningId),
    kit_version: kitVersion,
  };
  const kit = buildKitZip(clientKitDir, buildRoot, provisionId, {
    n8n_url: r.n8n_url, n8n_token: r.n8n_token, n8n_mcp_token: r.n8n_mcp_token,
  }, identity);
  markPhase(state, 'kit', 'done');
  markPhase(state, 'pronto', 'done');
  await persist();

  return {
    provisionId, provisioningId, identity,
    n8n_url: r.n8n_url, n8n_owner: r.n8n_owner ?? null,
    zipPath: kit.zipPath, sizeBytes: kit.sizeBytes,
    state,
  };
}
