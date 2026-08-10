import { PHASES, newState, markPhase } from '../lib/provision-state.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('provision-state');

t('PHASES in expected order', PHASES.join(',') === 'solicitacao,infra,dominio,setup,licenca,kit,pronto');

const s = newState();
t('all phases start as pending', s.phases.every((p) => p.status === 'pending'));
t('initial state', s.state === 'requested');
t('one phase per PHASE', s.phases.length === PHASES.length);

markPhase(s, 'infra', 'running');
const infra = s.phases.find((p) => p.name === 'infra');
t('infra running has started_at', typeof infra.started_at === 'string');
t('current_phase = infra', s.current_phase === 'infra');
t('state mapped to running', s.state === 'infra.creating');

markPhase(s, 'infra', 'done');
t('infra done has ended_at', typeof infra.ended_at === 'string');

markPhase(s, 'setup', 'error', 'owner-setup falhou');
const setup = s.phases.find((p) => p.name === 'setup');
t('setup error stores message', setup.error === 'owner-setup falhou');
t('state becomes error.setup', s.state === 'error.setup');

markPhase(s, 'licenca', 'skipped');
const licenca = s.phases.find((p) => p.name === 'licenca');
t('licenca skipped has ended_at (terminal, not left hanging)', typeof licenca.ended_at === 'string');

let threw = false;
try { markPhase(s, 'inexistente', 'running'); } catch { threw = true; }
t('unknown phase throws', threw === true);
done();
