// email-worker — captures the n8n license key from email (Cloudflare Email Routing → this Worker).
// Original implementation for n8n-governance-kit (mechanism audited from a private reference repo, new code).
// Flow: n8n sends an email with the key → domain catch-all routes it here → extract + store in KV.
// The provisioner polls: GET /key?addr=<email> (header x-api-key).

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const KEY_PATTERNS = [
  new RegExp(`[?&]key=(?:3D)?(${UUID})`, 'i'),   // ?key=<uuid> ou ?key=3D<uuid> (= QP-encoded). n8n usa este.
  new RegExp(`\\b(${UUID})\\b`, 'i'),            // uuid solto
  /(eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})/,  // JWT
];

// Only unfolds soft line breaks from QP (=\r\n). Does NOT decode =XX (would corrupt a literal `=` followed by hex).
const unfoldQP = (s) => s.replace(/=\r?\n/g, '');

export function extractKey(raw) {
  // Do NOT strip HTML tags first: n8n's key comes in the href of an <a> tag (?key=...).
  const text = unfoldQP(raw);
  for (const re of KEY_PATTERNS) { const m = text.match(re); if (m) return m[1] || m[0]; }
  return null;
}

export default {
  // Cloudflare Email Worker handler
  async email(message, env) {
    const raw = await new Response(message.raw).text();
    const addr = String(message.to || '').toLowerCase();
    const rec = {
      to: addr, from: message.from, license_key: extractKey(raw),
      received_at: new Date().toISOString(), raw_snippet: raw.slice(0, 400),
    };
    if (addr) await env.email_license_keys.put(addr, JSON.stringify(rec), { expirationTtl: 2592000 }); // 30d
    await env.email_license_keys.put('__last__', JSON.stringify(rec), { expirationTtl: 604800 });       // 7d
  },

  // Endpoint de leitura para o provisionador: GET /key?addr=<email>  (header x-api-key)
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/key') return new Response('equipe-invisivel email-worker', { status: 200 });
    if ((request.headers.get('x-api-key') || '') !== env.READ_SECRET) {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    const addr = String(url.searchParams.get('addr') || '').toLowerCase();
    const v = await env.email_license_keys.get(addr);
    if (!v) return Response.json({ error: 'not_found', addr }, { status: 404 });
    return new Response(v, { headers: { 'content-type': 'application/json' } });
  },
};
