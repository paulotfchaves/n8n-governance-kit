import { runProvision } from '../lib/provision-runner.mjs';
import { deriveUpdateToken } from '../lib/identity.mjs';
import { provision as realProvision } from '../../provisioner/railway-provision.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('provision-runner');
const SECRET = 'master-secret-de-teste-32-bytes-ok-aqui';

// fake provision that fires the internal phases and returns the tokens (no Railway)
function fakeProvision({ onPhase }) {
  for (const p of ['infra', 'dominio', 'setup', 'licenca']) { onPhase(p, 'running'); onPhase(p, 'done'); }
  return Promise.resolve({ n8n_url: 'https://x.up.railway.app', n8n_token: 'tok', n8n_mcp_token: 'mcp', n8n_owner: { email: 'o@x', password: 'p' } });
}

// --- full path ---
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

t('all phases done', res.state.phases.every((p) => p.status === 'done'));
t('final state ready', res.state.state === 'ready');
t('identity.provisioning_id = PROV1', res.identity.provisioning_id === 'PROV1');
t('identity.email from buyer', res.identity.email === 'a@b.com');
t('identity.update_token = HKDF(secret, PROV1)', res.identity.update_token === deriveUpdateToken(SECRET, 'PROV1'));
t('control_url comes from config, not hardcoded', res.identity.control_url === 'https://control.exemplo');
t('buildKitZip received the identity', builtCalls[0].identity.provisioning_id === 'PROV1');
t('buildKitZip received the 3 tokens', builtCalls[0].tokens.n8n_url === 'https://x.up.railway.app' && builtCalls[0].tokens.n8n_token === 'tok' && builtCalls[0].tokens.n8n_mcp_token === 'mcp');
t('persist called with final state ready', persisted.includes('ready'));
t('persist recorded progress (multiple states)', persisted.length >= 3);
t('Railway token NEVER appears in the identity', !JSON.stringify(res.identity).includes('rwtok'));

// --- error: provision throws → current phase becomes error, propagates ---
let threw = false;
try {
  await runProvision(
    { projectName: 'Falha', railwayToken: 'x', masterSecret: SECRET },
    { provision: ({ onPhase }) => { onPhase('infra', 'running'); throw new Error('deploy CRASHED'); }, buildKitZip: () => ({}), persistProvision: async () => {} },
  );
} catch (e) { threw = e.message.includes('CRASHED'); }
t('provision error propagates', threw === true);

// --- real provision in dryRun: additive onPhase does not break, returns dryRun ---
const dry = await runProvision(
  { projectName: 'Dry', dryRun: true, masterSecret: SECRET },
  { provision: realProvision, buildKitZip: () => ({}), persistProvision: async () => {} },
);
t('real provision dryRun → dryRun:true (additive onPhase does not break)', dry.dryRun === true);
t('dryRun does not bake kit (no identity)', dry.identity === undefined);

// --- control_url comes from args/env, never hardcoded ---
{
  const deps = {
    provision: fakeProvision,
    buildKitZip: () => ({ zipPath: '/tmp/z.zip', sizeBytes: 1 }),
    persistProvision: async () => {},
  };
  const r1 = await runProvision({ projectName: 'p', masterSecret: SECRET, controlUrl: 'https://meu-fork.exemplo' }, deps);
  t('control_url comes from args', r1.identity.control_url === 'https://meu-fork.exemplo');

  delete process.env.CONTROL_URL;
  const r2 = await runProvision({ projectName: 'p', masterSecret: SECRET }, deps);
  t('control_url is null when not configured', r2.identity.control_url === null);
}

// --- the Railway token must not reach ANYTHING that is persisted ---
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
  t('token does not go to persistProvision', !persistedRows.some(hay));
  t('token does not go to the kit (tokens or identity)', !builtPayloads.some(hay));
  t('token does not appear in runProvision return value', !hay(r));
}

done();
