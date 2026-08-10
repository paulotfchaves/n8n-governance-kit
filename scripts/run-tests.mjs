#!/usr/bin/env node
// run-tests.mjs — entrypoint único de testes. Descobre arquivos por padrão (git ls-files),
// roda cada um em subprocesso, conta asserções numericamente (✅ PASS / ❌ FAIL por linha),
// reporta SKIPPED com motivo. Sai 1 se qualquer arquivo falhar.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');

// Descobre arquivos de teste via git ls-files (fonte da verdade — lista fixa é como 19 se perderam).
function discoverTests() {
  const result = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('git ls-files falhou: ' + result.stderr);
  return result.stdout
    .split('\n')
    .filter((f) => /test-.*\.(mjs|js)$/.test(f) && !f.includes('node_modules'))
    .sort();
}

// Argumentos necessários por arquivo (derivados da classificação do Step 2).
// test-wire.mjs exige um tmpdir como argv[2].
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
    // captura stdout+stderr combinados para preservar a ordem real de saída
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: timeoutMs,
  });
  const output = (result.stdout || '') + (result.stderr || '');
  // Detecta timeout via signal SIGTERM ou error code ETIMEDOUT
  const timedOut = result.signal === 'SIGTERM' || result.error?.code === 'ETIMEDOUT';
  return { output, status: result.status ?? 1, timedOut };
}

// Conta asserções linha a linha (nunca assume que toda linha é asserção —
// há saída intercalada como [provision <id>] ... em test-provision-runner).
//
// Dois padrões de saída coexistem no repo:
//   Padrão A (harness.mjs):   "✅ PASS  <nome>" / "❌ FAIL  <nome>"
//   Padrão B (scripts legados): "✅ <nome>" / "❌ <nome>"  (sem a palavra PASS/FAIL)
//
// Para distinguir o ✅ de asserção do 🎉 de resumo (que também pode conter ✅),
// contamos apenas linhas que começam com ✅ ou ❌ (após trim), excluindo linhas
// de resumo finais (🎉 / 💥).
function countAssertions(output) {
  let passed = 0;
  let failed = 0;
  const skipLines = [];
  for (const line of output.split('\n')) {
    const t = line.trim();
    // Linhas de resumo final — não contar como asserção.
    if (t.startsWith('🎉') || t.startsWith('💥')) continue;
    if (t.startsWith('✅')) passed++;
    else if (t.startsWith('❌')) failed++;
    // Detecta skip declarado pelo harness (⏭️) ou por testes que imprimem ⏭️ sem prefixo fixo.
    else if (t.startsWith('⏭️')) skipLines.push(t);
  }
  return { passed, failed, skipLines };
}

// ─── main ────────────────────────────────────────────────────────────────────

const FORBID_DB_SKIPS = process.env.FORBID_DB_SKIPS === '1';

const files = discoverTests();
console.log(`\n⚙️  Equipe Invisível — suíte de testes`);
if (FORBID_DB_SKIPS) {
  console.log(`   ⚠️  FORBID_DB_SKIPS=1 — skips por falta de banco viram falha`);
}
console.log(`   ${files.length} arquivo(s) encontrado(s) via git ls-files\n`);
console.log('─'.repeat(72));

let tmpDir;
// Cria tmpdir uma vez só para test-wire (reutilizado — o teste sobrescreve o que precisa).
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

  // Detecta se o skip é por falta de banco (TEST_DATABASE_URL ausente).
  const isDbSkip =
    isSkippedEntirely &&
    skipLines.some((l) => /TEST_DATABASE_URL|banco|database/i.test(l));

  // Detecta skip parcial por banco (arquivo rodou mas alguns casos foram pulados por banco).
  const hasPartialDbSkip =
    !isSkippedEntirely &&
    skipLines.some((l) => /TEST_DATABASE_URL|banco|database/i.test(l));

  // Saída vazia (0 asserções executadas) é FAIL, não PASS.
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
    countStr = ' (FORBID_DB_SKIPS=1 — skip por falta de banco é falha obrigatória)';
  } else if (isSkippedEntirely) {
    countStr = '';
  } else if (zeroAssertions) {
    countStr = ' (0 asserções executadas — teste não imprimiu nada)';
  } else if (timedOut) {
    countStr = ` (timeout após ${process.env.TEST_FILE_TIMEOUT_MS || 120000}ms)`;
  } else {
    countStr = ` (${passed}/${passed + failed} asserções)`;
  }

  console.log(`\n${statusLabel}  ${file}${countStr}`);

  if (skipLines.length > 0) {
    for (const sl of skipLines) {
      console.log(`        ${sl}`);
    }
  }

  // Em falha: mostra a saída completa para diagnóstico.
  if (failed > 0 || (status !== 0 && !isSkippedEntirely) || timedOut || zeroAssertions || failReason === 'db-skip-forbidden') {
    const indent = output.split('\n').map((l) => '    ' + l).join('\n');
    console.log(indent);
  }

  results.push({ file, statusLabel, passed, failed, skipLines, isSkippedEntirely, failReason });
}

// Limpa tmpdir do wire.
if (tmpDir) {
  try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}

// ─── resumo final ─────────────────────────────────────────────────────────────
console.log('\n' + '─'.repeat(72));
console.log(`\n📋 RESUMO — ${files.length} arquivo(s)\n`);

for (const r of results) {
  const countStr = r.isSkippedEntirely && r.failReason !== 'db-skip-forbidden'
    ? ''
    : ` — ${r.passed}/${r.passed + r.failed} asserções`;
  console.log(`  ${r.statusLabel}  ${r.file}${countStr}`);
  if (r.skipLines.length > 0) {
    for (const sl of r.skipLines) console.log(`           ${sl}`);
  }
  if (r.failReason === 'db-skip-forbidden') {
    console.log(`           ❌ FORBID_DB_SKIPS=1 — skip por banco proibido no CI`);
  }
}

const skippedCount = results.filter((r) => r.isSkippedEntirely && r.failReason !== 'db-skip-forbidden').length;
const partialSkips = results.filter((r) => !r.isSkippedEntirely && r.skipLines.length > 0 && r.failReason !== 'db-skip-forbidden');
const dbSkipFails = results.filter((r) => r.failReason === 'db-skip-forbidden');

console.log(`\n  Asserções executadas : ${totalPassed + totalFailed}`);
console.log(`  Passaram             : ${totalPassed}`);
console.log(`  Falharam             : ${totalFailed}`);
if (skippedCount > 0) {
  console.log(`  Arquivos skipped     : ${skippedCount} (recurso externo indisponível)`);
}
if (partialSkips.length > 0) {
  console.log(`  Skips parciais       : ${partialSkips.length} arquivo(s) com casos pulados`);
}
if (dbSkipFails.length > 0) {
  console.log(`  Falhas por skip-banco : ${dbSkipFails.length} arquivo(s) (FORBID_DB_SKIPS=1)`);
  for (const r of dbSkipFails) {
    console.log(`    ❌ ${r.file}`);
    for (const sl of r.skipLines) console.log(`       ${sl}`);
  }
}

if (anyFailure) {
  console.log('\n💥 FALHA — um ou mais testes não passaram.\n');
  process.exit(1);
} else {
  console.log('\n🎉 TUDO PASSOU\n');
  process.exit(0);
}
