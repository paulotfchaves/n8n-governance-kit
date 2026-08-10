import { runProvision } from '../lib/provision-runner.mjs';
import { deriveUpdateToken } from '../lib/identity.mjs';
import { provision as realProvision } from '../../provisioner/railway-provision.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('provision-runner');
const SECRET = 'master-secret-de-teste-32-bytes-ok-aqui';

// fake provision que dispara as fases internas e devolve os tokens (sem Railway)
function fakeProvision({ onPhase }) {
  for (const p of ['infra', 'dominio', 'setup', 'licenca']) { onPhase(p, 'running'); onPhase(p, 'done'); }
  return Promise.resolve({ n8n_url: 'https://x.up.railway.app', n8n_token: 'tok', n8n_mcp_token: 'mcp', n8n_owner: { email: 'o@x', password: 'p' } });
}

// --- caminho completo ---
const builtCalls = [];
const persisted = [];
const res = await runProvision(
  { buyer: { provisioning_id: 'BUYER1', email: 'a@b.com', plano: 'default' }, projectName: 'Loja X', railwayToken: 'rwtok', masterSecret: SECRET, controlUrl: 'https://control.exemplo' },
  {
    provision: fakeProvision,
    buildKitZip: (kitDir, root, jobId, tokens, identity) => { builtCalls.push({ tokens, identity }); return { zipPath: '/tmp/z.zip', sizeBytes: 123 }; },
    persistProvision: async (id, row) => { persisted.push(row.state); },
    provisioningId: 'PROV1',
  },
);

t('todas as fases done', res.state.phases.every((p) => p.status === 'done'));
t('state final ready', res.state.state === 'ready');
t('identity.provisioning_id = PROV1', res.identity.provisioning_id === 'PROV1');
t('identity.email do buyer', res.identity.email === 'a@b.com');
t('identity.update_token = HKDF(secret, PROV1)', res.identity.update_token === deriveUpdateToken(SECRET, 'PROV1'));
t('control_url vem da config, não hardcoded', res.identity.control_url === 'https://control.exemplo');
t('buildKitZip recebeu a identity', builtCalls[0].identity.provisioning_id === 'PROV1');
t('buildKitZip recebeu os 3 tokens', builtCalls[0].tokens.n8n_url === 'https://x.up.railway.app' && builtCalls[0].tokens.n8n_token === 'tok' && builtCalls[0].tokens.n8n_mcp_token === 'mcp');
t('persist chamado com estado final ready', persisted.includes('ready'));
t('persist registrou progresso (varios estados)', persisted.length >= 3);
t('token Railway NUNCA aparece na identity', !JSON.stringify(res.identity).includes('rwtok'));

// --- erro: provision lanca → fase corrente vira error, propaga ---
let threw = false;
try {
  await runProvision(
    { projectName: 'Falha', railwayToken: 'x', masterSecret: SECRET },
    { provision: ({ onPhase }) => { onPhase('infra', 'running'); throw new Error('deploy CRASHED'); }, buildKitZip: () => ({}), persistProvision: async () => {} },
  );
} catch (e) { threw = e.message.includes('CRASHED'); }
t('erro do provision propaga', threw === true);

// --- real provision em dryRun: onPhase additivo nao quebra, retorna dryRun ---
const dry = await runProvision(
  { projectName: 'Dry', dryRun: true, masterSecret: SECRET },
  { provision: realProvision, buildKitZip: () => ({}), persistProvision: async () => {} },
);
t('real provision dryRun → dryRun:true (onPhase additivo nao quebra)', dry.dryRun === true);
t('dryRun nao baka kit (sem identity)', dry.identity === undefined);

// --- control_url vem de args/env, nunca hardcoded ---
{
  const deps = {
    provision: fakeProvision,
    buildKitZip: () => ({ zipPath: '/tmp/z.zip', sizeBytes: 1 }),
    persistProvision: async () => {},
  };
  const r1 = await runProvision({ projectName: 'p', masterSecret: SECRET, controlUrl: 'https://meu-fork.exemplo' }, deps);
  t('control_url vem de args', r1.identity.control_url === 'https://meu-fork.exemplo');

  delete process.env.CONTROL_URL;
  const r2 = await runProvision({ projectName: 'p', masterSecret: SECRET }, deps);
  t('control_url é null quando não configurado', r2.identity.control_url === null);
}

// --- o token Railway não pode alcançar NADA que é persistido ---
{
  const TOKEN = 'rw-token-secretissimo-9f8e7d';
  const persistedRows = [];
  const builtPayloads = [];
  const r = await runProvision(
    { buyer: { provisioning_id: 'B1', email: 'a@b.com', plano: 'default' }, projectName: 'Loja', railwayToken: TOKEN, masterSecret: SECRET, controlUrl: 'https://c.exemplo' },
    {
      provision: fakeProvision,
      buildKitZip: (kitDir, root, jobId, tokens, identity) => { builtPayloads.push({ tokens, identity }); return { zipPath: '/tmp/z.zip', sizeBytes: 1 }; },
      persistProvision: async (id, row) => { persistedRows.push(row); },
    },
  );
  const hay = (o) => JSON.stringify(o).includes(TOKEN);
  t('token não vai para persistProvision', !persistedRows.some(hay));
  t('token não vai para o kit (tokens nem identity)', !builtPayloads.some(hay));
  t('token não vai no retorno de runProvision', !hay(r));
}

done();
