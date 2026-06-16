// test-gate.mjs — smoke test E2E do subscriber-gate (não precisa de Railway nem rede).
// Roda: node test-gate.mjs  → imprime PASS/FAIL por caso e sai 1 se algo falhar.

import { checkSubscriber, loadAllowlist } from './subscriber-gate.mjs';

let fails = 0;
const t = (name, cond) => {
  const ok = !!cond;
  if (!ok) fails++;
  console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`);
};

// Lista fixa pros testes (não depende do allowlist.txt real)
const list = loadAllowlist({ env: { SUBSCRIBER_EMAILS: 'cliente@gmail.com, Maria@Loja.com ' } });

t('assinante exato → autorizado', checkSubscriber('cliente@gmail.com', list).authorized);
t('case-insensitive → autorizado', checkSubscriber('CLIENTE@GMAIL.COM', list).authorized);
t('espaços nas pontas → autorizado', checkSubscriber('  cliente@gmail.com  ', list).authorized);
t('email com case misto na lista → autorizado', checkSubscriber('maria@loja.com', list).authorized);
t('não-assinante → negado', checkSubscriber('intruso@x.com', list).authorized === false);
t('motivo do negado é nao_assinante', checkSubscriber('intruso@x.com', list).reason === 'nao_assinante');
t('email inválido → negado', checkSubscriber('semarroba', list).authorized === false);
t('vazio → negado', checkSubscriber('', list).authorized === false);

// Fail-closed: allowlist vazia nega ATÉ email bem-formado
const empty = loadAllowlist({ env: { SUBSCRIBER_EMAILS: '' }, file: '/caminho/inexistente.txt' });
t('FAIL-CLOSED: lista vazia nega assinante válido', checkSubscriber('cliente@gmail.com', empty).authorized === false);
t('FAIL-CLOSED: motivo é allowlist_vazia_fail_closed', checkSubscriber('cliente@gmail.com', empty).reason === 'allowlist_vazia_fail_closed');

// Comentários e linhas vazias ignorados (simula arquivo)
const fromEnvWithJunk = loadAllowlist({ env: { SUBSCRIBER_EMAILS: 'a@b.com,,a@b.com' } });
t('dedup/normalização (Set) → 1 entrada', fromEnvWithJunk.size === 1);

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`}`);
process.exit(fails === 0 ? 0 : 1);
