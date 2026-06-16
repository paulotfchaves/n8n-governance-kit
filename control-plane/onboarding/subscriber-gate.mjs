// subscriber-gate.mjs — gate de autorização: só assinantes (email na allowlist) provisionam.
// Núcleo PURO (sem node:fs no topo) → roda em Node E em Cloudflare Worker.
// Guardrails: normalização, fail-closed.
//
// Fonte da allowlist (quem chama escolhe):
//   - Worker (CF): parseEmails(env.SUBSCRIBER_EMAILS)         ← env, pois Worker não lê arquivo em runtime
//   - Node/server: await loadAllowlistFromFile('allowlist.txt') ← txt funciona em Node
// Se a lista ficar vazia → FAIL-CLOSED (nega tudo).

const norm = (s) => String(s ?? '').trim().toLowerCase();

// Aceita CSV ("a@x.com,b@y.com") ou multilinha (arquivo); ignora vazias e comentários (#).
export function parseEmails(text) {
  if (!text) return new Set();
  return new Set(
    String(text)
      .split(/[\n,]/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map(norm)
      .filter(Boolean),
  );
}

export function checkSubscriber(email, allowlist) {
  const e = norm(email);
  if (!e || !e.includes('@')) return { authorized: false, reason: 'email_invalido', email: e };
  if (!allowlist || allowlist.size === 0) return { authorized: false, reason: 'allowlist_vazia_fail_closed', email: e };
  if (allowlist.has(e)) return { authorized: true, reason: 'assinante_confirmado', email: e };
  return { authorized: false, reason: 'nao_assinante', email: e };
}

export function auditLine(result, ts) {
  return JSON.stringify({ ts: ts || null, email: result.email, authorized: result.authorized, reason: result.reason });
}

// Conveniência Node-only (fs lazy → não quebra import em Worker). NÃO usar em Cloudflare Worker.
export async function loadAllowlistFromFile(file) {
  try {
    const { readFileSync } = await import('node:fs');
    return parseEmails(readFileSync(file, 'utf8'));
  } catch {
    return new Set(); // fail-closed
  }
}
