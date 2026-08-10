// provision-runner.mjs — orquestra o provision FASEADO: liga railway-provision a maquina de fases,
// persiste o estado, e baka a identidade do comprador no kit. As deps (provision, buildKitZip,
// persistProvision) sao injetaveis → testavel sem Railway/DB. Token Railway NUNCA e persistido.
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
    // DOIS ids distintos de proposito:
    //   provisioningId = id do COMPRADOR (vai no identity.json, base do update_token HKDF)
    //   provisionId    = id do JOB/provisao (chave da tabela provisions, nome do zip)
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

  // onPhase liga os passos internos do provision() a maquina de fases (persiste best-effort)
  const onPhase = (name, status, err) => { markPhase(state, name, status, err); void persist(); };

  let r;
  try {
    // log real (nao no-op): e por aqui que a falha da troca de identidade do owner chega no log da
    // plataforma. Com `() => {}` a linha so existia rodando o provisionador pela CLI, e em producao
    // o usuario recebia alias+senha gerada sem explicacao e o operador nunca ficava sabendo.
    r = await provision({ token: railwayToken, name: projectName, workspaceId, dryRun, smokeTested, ownerEmail, ownerPassword, onPhase, log: (m) => console.log(`[provision ${provisionId}] ${m}`) });
  } catch (err) {
    markPhase(state, state.current_phase || 'infra', 'error', err.message);
    await persist();
    throw err;
  }

  if (dryRun) { await persist(); return { dryRun: true, provisionId, state }; }

  // fase kit: deriva o update_token, baka a identidade e zipa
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
