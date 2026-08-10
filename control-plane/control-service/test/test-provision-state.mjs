import { PHASES, newState, markPhase } from '../lib/provision-state.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('provision-state');

t('PHASES na ordem esperada', PHASES.join(',') === 'solicitacao,infra,dominio,setup,licenca,kit,pronto');

const s = newState();
t('todas as fases comecam pending', s.phases.every((p) => p.status === 'pending'));
t('state inicial', s.state === 'requested');
t('uma fase por PHASE', s.phases.length === PHASES.length);

markPhase(s, 'infra', 'running');
const infra = s.phases.find((p) => p.name === 'infra');
t('infra running tem started_at', typeof infra.started_at === 'string');
t('current_phase = infra', s.current_phase === 'infra');
t('state mapeado em running', s.state === 'infra.creating');

markPhase(s, 'infra', 'done');
t('infra done tem ended_at', typeof infra.ended_at === 'string');

markPhase(s, 'setup', 'error', 'owner-setup falhou');
const setup = s.phases.find((p) => p.name === 'setup');
t('setup error guarda mensagem', setup.error === 'owner-setup falhou');
t('state vira error.setup', s.state === 'error.setup');

markPhase(s, 'licenca', 'skipped');
const licenca = s.phases.find((p) => p.name === 'licenca');
t('licenca skipped tem ended_at (terminal, não fica pendurada)', typeof licenca.ended_at === 'string');

let threw = false;
try { markPhase(s, 'inexistente', 'running'); } catch { threw = true; }
t('fase desconhecida lanca', threw === true);
done();
