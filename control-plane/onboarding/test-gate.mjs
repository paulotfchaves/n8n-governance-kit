// test-gate.mjs — smoke test E2E do subscriber-gate (não precisa de Railway nem rede).
// Roda: node test-gate.mjs  → imprime PASS/FAIL por caso e sai 1 se algo falhar.

import { checkSubscriber, parseEmails } from './subscriber-gate.mjs';

let fails = 0;
const t = (name, cond) => {
  const ok = !!cond;
  if (!ok) fails++;
  console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`);
};

const list = parseEmails('cliente@gmail.com, Maria@Loja.com ');

t('assinante exato → autorizado', checkSubscriber('cliente@gmail.com', list).authorized);
t('case-insensitive → autorizado', checkSubscriber('CLIENTE@GMAIL.COM', list).authorized);
t('espaços nas pontas → autorizado', checkSubscriber('  cliente@gmail.com  ', list).authorized);
t('email com case misto na lista → autorizado', checkSubscriber('maria@loja.com', list).authorized);
t('não-assinante → negado', checkSubscriber('intruso@x.com', list).authorized === false);
t('motivo do negado é nao_assinante', checkSubscriber('intruso@x.com', list).reason === 'nao_assinante');
t('email inválido → negado', checkSubscriber('semarroba', list).authorized === false);
t('vazio → negado', checkSubscriber('', list).authorized === false);

// Fail-closed: allowlist vazia nega ATÉ email bem-formado
const empty = parseEmails('');
t('FAIL-CLOSED: lista vazia nega assinante válido', checkSubscriber('cliente@gmail.com', empty).authorized === false);
t('FAIL-CLOSED: motivo é allowlist_vazia_fail_closed', checkSubscriber('cliente@gmail.com', empty).reason === 'allowlist_vazia_fail_closed');

// Dedup + comentários/linhas ignorados (simula arquivo multilinha)
const fromFileLike = parseEmails('# comentario\na@b.com\n\na@b.com\n');
t('dedup/normalização (Set) → 1 entrada', fromFileLike.size === 1);
t('comentário ignorado', !fromFileLike.has('# comentario'));

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`}`);
process.exit(fails === 0 ? 0 : 1);
