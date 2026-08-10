// test-license-phase.mjs — a fase licenca precisa refletir licenseActivated, não ser verde fixa.
// Roda: node control-plane/provisioner/test-license-phase.mjs
import { licensePhaseStatus } from './railway-provision.mjs';

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };

t('licença ativada → done', licensePhaseStatus(true) === 'done');
t('licença não ativada → skipped, não done', licensePhaseStatus(false) === 'skipped');
t('licença não ativada nunca reporta done', licensePhaseStatus(false) !== 'done');

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`}`);
process.exit(fails === 0 ? 0 : 1);
