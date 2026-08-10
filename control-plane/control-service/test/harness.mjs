// harness.mjs — minimal runner (no framework). Same direct style (plain node, no test lib)
// already validated in the test-*.mjs scripts of the legacy onboarding (removed; see git af2100a).
export function makeRunner(suite) {
  let fails = 0;
  const t = (name, cond) => {
    const ok = !!cond;
    if (!ok) fails++;
    console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`);
  };
  const done = () => {
    console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (${suite})`);
    process.exit(fails === 0 ? 0 : 1);
  };
  const skip = (reason) => {
    console.log(`⏭️  SKIP (${suite}): ${reason}`);
    process.exit(0);
  };
  return { t, done, skip };
}
