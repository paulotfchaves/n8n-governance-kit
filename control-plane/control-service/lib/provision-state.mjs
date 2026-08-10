// provision-state.mjs — maquina de fases do provisionamento (espelha o padrao do genio).
// Persistida em provisions.phases (jsonb). NUNCA guardar token aqui.
export const PHASES = ['solicitacao', 'infra', 'dominio', 'setup', 'licenca', 'kit', 'pronto'];

const STATE_BY_PHASE = {
  solicitacao: 'requested',
  infra: 'infra.creating',
  dominio: 'infra.domain',
  setup: 'infra.setup',
  licenca: 'infra.license',
  kit: 'kit.building',
  pronto: 'ready',
};

export function newState() {
  return {
    state: 'requested',
    current_phase: null,
    phases: PHASES.map((name) => ({ name, status: 'pending', started_at: null, ended_at: null, error: null })),
  };
}

export function markPhase(state, name, status, error = null) {
  const p = state.phases.find((x) => x.name === name);
  if (!p) throw new Error(`fase desconhecida: ${name}`);
  p.status = status;
  const now = new Date().toISOString();
  if (status === 'running') { p.started_at = now; p.error = null; state.current_phase = name; }
  if (status === 'done' || status === 'error' || status === 'skipped') p.ended_at = now;
  if (status === 'error') p.error = error ? String(error).slice(0, 500) : 'erro';
  state.state = status === 'error' ? `error.${name}` : (STATE_BY_PHASE[name] || state.state);
  return state;
}
