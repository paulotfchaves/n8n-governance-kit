#!/usr/bin/env node
// run-tests.mjs — single test entrypoint. Discovers files by pattern (git ls-files),
// runs each in a subprocess, counts assertions numerically (✅ PASS / ❌ FAIL per line),
// reports SKIPPED with a reason. Exits 1 if any file fails.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');

// Discovers test files via git ls-files (source of truth — a fixed list is how 19 got lost).
function discoverTests() {
  const result = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('git ls-files failed: ' + result.stderr);
  return result.stdout
    .split('\n')
    .filter((f) => /test-.*\.(mjs|js)$/.test(f) && !f.includes('node_modules'))
    .sort();
}

// Arguments required per file (derived from the Step 2 classification).
// test-wire.mjs requires a tmpdir as argv[2].
function argsFor(file, tmpDir) {
  if (file.endsWith('test-wire.mjs')) return [tmpDir];
  return [];
}

function runFile(file, extraArgs) {
  const absPath = join(ROOT, file);
  const timeoutMs = parseInt(process.env.TEST_FILE_TIMEOUT_MS || '120000', 10);
  const result = spawnSync(process.execPath, [absPath, ...extraArgs], {
    cwd: ROOT,
    encoding: 'utf8',
    // capture stdout+stderr combined to preserve the real output order
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: timeoutMs,
  });
  const output = (result.stdout || '') + (result.stderr || '');
  // Detect timeout via SIGTERM signal or ETIMEDOUT error code
  const timedOut = result.signal === 'SIGTERM' || result.error?.code === 'ETIMEDOUT';
  return { output, status: result.status ?? 1, timedOut };
}

// Counts assertions line by line (never assumes every line is an assertion —
// there is interleaved output like [provision <id>] ... in test-provision-runner).
//
// Two output patterns coexist in the repo:
//   Pattern A (harness.mjs):   "✅ PASS  <name>" / "❌ FAIL  <name>"
//   Pattern B (legacy scripts): "✅ <name>" / "❌ <name>"  (without the word PASS/FAIL)
//
// To distinguish the assertion ✅ from the summary 🎉 (which may also contain ✅),
// we count only lines that start with ✅ or ❌ (after trim), excluding the final
// summary lines (🎉 / 💥).
function countAssertions(output) {
  let passed = 0;
  let failed = 0;
  const skipLines = [];
  for (const line of output.split('\n')) {
    const t = line.trim();
    // Final summary lines — do not count as an assertion.
    if (t.startsWith('🎉') || t.startsWith('💥')) continue;
    if (t.startsWith('✅')) passed++;
    else if (t.startsWith('❌')) failed++;
    // Detect a skip declared by the harness (⏭️) or by tests that print ⏭️ without a fixed prefix.
    else if (t.startsWith('⏭️')) skipLines.push(t);
  }
  return { passed, failed, skipLines };
}

// ─── main ────────────────────────────────────────────────────────────────────

const FORBID_DB_SKIPS = process.env.FORBID_DB_SKIPS === '1';

const files = discoverTests();
console.log(`\n⚙️  n8n-governance-kit — test suite`);
if (FORBID_DB_SKIPS) {
  console.log(`   ⚠️  FORBID_DB_SKIPS=1 — skips due to a missing database become failures`);
}
console.log(`   ${files.length} file(s) found via git ls-files\n`);
console.log('─'.repeat(72));

let tmpDir;
// Create the tmpdir only once for test-wire (reused — the test overwrites what it needs).
if (files.some((f) => f.endsWith('test-wire.mjs'))) {
  tmpDir = mkdtempSync(join(tmpdir(), 'run-tests-wire-'));
}

let totalPassed = 0;
let totalFailed = 0;
let anyFailure = false;
const results = [];

for (const file of files) {
  const extraArgs = argsFor(file, tmpDir);
  const { output, status, timedOut } = runFile(file, extraArgs);
  const { passed, failed, skipLines } = countAssertions(output);

  const isSkippedEntirely =
    status === 0 && passed === 0 && failed === 0 && skipLines.length > 0;

  // Detect whether the skip is due to a missing database (TEST_DATABASE_URL absent).
  const isDbSkip =
    isSkippedEntirely &&
    skipLines.some((l) => /TEST_DATABASE_URL|banco|database/i.test(l));

  // Detect a partial DB skip (the file ran but some cases were skipped due to the database).
  const hasPartialDbSkip =
    !isSkippedEntirely &&
    skipLines.some((l) => /TEST_DATABASE_URL|banco|database/i.test(l));

  // Empty output (0 assertions executed) is a FAIL, not a PASS.
  const zeroAssertions = passed === 0 && failed === 0 && skipLines.length === 0;

  let statusLabel;
  let failReason = null;
  if (timedOut) {
    statusLabel = '❌ FAIL';
    failReason = 'timeout';
    anyFailure = true;
  } else if (zeroAssertions) {
    statusLabel = '❌ FAIL';
    failReason = 'zero-assertions';
    anyFailure = true;
  } else if (FORBID_DB_SKIPS && (isDbSkip || hasPartialDbSkip)) {
    statusLabel = '❌ FAIL';
    failReason = 'db-skip-forbidden';
    anyFailure = true;
  } else if (failed > 0 || (status !== 0 && !isSkippedEntirely)) {
    statusLabel = '❌ FAIL';
    anyFailure = true;
  } else if (isSkippedEntirely) {
    statusLabel = '⏭️  SKIP';
  } else {
    statusLabel = '✅ PASS';
  }

  totalPassed += passed;
  totalFailed += failed;

  let countStr = '';
  if (failReason === 'db-skip-forbidden') {
    countStr = ' (FORBID_DB_SKIPS=1 — a skip due to a missing database is a mandatory failure)';
  } else if (isSkippedEntirely) {
    countStr = '';
  } else if (zeroAssertions) {
    countStr = ' (0 assertions executed — the test printed nothing)';
  } else if (timedOut) {
    countStr = ` (timeout after ${process.env.TEST_FILE_TIMEOUT_MS || 120000}ms)`;
  } else {
    countStr = ` (${passed}/${passed + failed} assertions)`;
  }

  console.log(`\n${statusLabel}  ${file}${countStr}`);

  if (skipLines.length > 0) {
    for (const sl of skipLines) {
      console.log(`        ${sl}`);
    }
  }

  // On failure: show the full output for diagnosis.
  if (failed > 0 || (status !== 0 && !isSkippedEntirely) || timedOut || zeroAssertions || failReason === 'db-skip-forbidden') {
    const indent = output.split('\n').map((l) => '    ' + l).join('\n');
    console.log(indent);
  }

  results.push({ file, statusLabel, passed, failed, skipLines, isSkippedEntirely, failReason });
}

// Clean up the wire tmpdir.
if (tmpDir) {
  try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}

// ─── final summary ─────────────────────────────────────────────────────────────
console.log('\n' + '─'.repeat(72));
console.log(`\n📋 SUMMARY — ${files.length} file(s)\n`);

for (const r of results) {
  const countStr = r.isSkippedEntirely && r.failReason !== 'db-skip-forbidden'
    ? ''
    : ` — ${r.passed}/${r.passed + r.failed} assertions`;
  console.log(`  ${r.statusLabel}  ${r.file}${countStr}`);
  if (r.skipLines.length > 0) {
    for (const sl of r.skipLines) console.log(`           ${sl}`);
  }
  if (r.failReason === 'db-skip-forbidden') {
    console.log(`           ❌ FORBID_DB_SKIPS=1 — DB skip forbidden in CI`);
  }
}

const skippedCount = results.filter((r) => r.isSkippedEntirely && r.failReason !== 'db-skip-forbidden').length;
const partialSkips = results.filter((r) => !r.isSkippedEntirely && r.skipLines.length > 0 && r.failReason !== 'db-skip-forbidden');
const dbSkipFails = results.filter((r) => r.failReason === 'db-skip-forbidden');

console.log(`\n  Assertions executed  : ${totalPassed + totalFailed}`);
console.log(`  Passed               : ${totalPassed}`);
console.log(`  Failed               : ${totalFailed}`);
if (skippedCount > 0) {
  console.log(`  Files skipped        : ${skippedCount} (external resource unavailable)`);
}
if (partialSkips.length > 0) {
  console.log(`  Partial skips        : ${partialSkips.length} file(s) with skipped cases`);
}
if (dbSkipFails.length > 0) {
  console.log(`  DB-skip failures     : ${dbSkipFails.length} file(s) (FORBID_DB_SKIPS=1)`);
  for (const r of dbSkipFails) {
    console.log(`    ❌ ${r.file}`);
    for (const sl of r.skipLines) console.log(`       ${sl}`);
  }
}

if (anyFailure) {
  console.log('\n💥 FAILURE — one or more tests did not pass.\n');
  process.exit(1);
} else {
  console.log('\n🎉 ALL PASSED\n');
  process.exit(0);
}
