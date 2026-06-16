// subscriber-gate.mjs — gate de autorização: só assinantes (email na allowlist) provisionam.
// Node ESM puro, zero deps. Guardrails: normalização, fail-closed, audit.
//
// Fonte da allowlist (prioridade):
//   1. env SUBSCRIBER_EMAILS = "a@x.com,b@y.com"   (atualiza sem redeploy)
//   2. arquivo allowlist.txt ao lado deste módulo   (1 email por linha; # = comentário)
// Se NENHUMA fonte carregar ou a lista ficar vazia → FAIL-CLOSED (nega tudo).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function loadAllowlist({ env = process.env, file = join(HERE, 'allowlist.txt') } = {}) {
  // Fonte 1: env tem prioridade
  if (env.SUBSCRIBER_EMAILS && env.SUBSCRIBER_EMAILS.trim()) {
    return new Set(env.SUBSCRIBER_EMAILS.split(',').map(norm).filter(Boolean));
  }
  // Fonte 2: arquivo
  try {
    const raw = readFileSync(file, 'utf8');
    const emails = raw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map(norm)
      .filter(Boolean);
    return new Set(emails);
  } catch {
    return new Set(); // fail-closed: sem fonte = lista vazia = nega tudo
  }
}

export function checkSubscriber(email, allowlist = loadAllowlist()) {
  const e = norm(email);
  if (!e || !e.includes('@')) return { authorized: false, reason: 'email_invalido', email: e };
  if (allowlist.size === 0) return { authorized: false, reason: 'allowlist_vazia_fail_closed', email: e };
  if (allowlist.has(e)) return { authorized: true, reason: 'assinante_confirmado', email: e };
  return { authorized: false, reason: 'nao_assinante', email: e };
}

// Audit: retorna a linha de log (quem chama decide onde gravar — KV, arquivo, console).
export function auditLine(result, ts) {
  return JSON.stringify({ ts: ts || null, email: result.email, authorized: result.authorized, reason: result.reason });
}
