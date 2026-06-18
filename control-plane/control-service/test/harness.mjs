// harness.mjs — runner minimo (sem framework). Espelha o estilo de test-gate.mjs.
export function makeRunner(suite) {
  let fails = 0;
  const t = (name, cond) => {
    const ok = !!cond;
    if (!ok) fails++;
    console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`);
  };
  const done = () => {
    console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (${suite})`);
    process.exit(fails === 0 ? 0 : 1);
  };
  const skip = (reason) => {
    console.log(`⏭️  SKIP (${suite}): ${reason}`);
    process.exit(0);
  };
  return { t, done, skip };
}
