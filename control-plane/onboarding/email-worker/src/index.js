// email-worker — captura a license key do n8n por email (Cloudflare Email Routing → este Worker).
// Reimplementação própria para Equipe Invisível (mecanismo auditado de repo privado de referência, código novo).
// Fluxo: n8n manda email com a chave → catch-all do domínio roteia pra cá → extrai + guarda no KV.
// O provisionador faz poll: GET /key?addr=<email> (header x-api-key).

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const KEY_PATTERNS = [
  new RegExp(`[?&]key=(?:3D)?(${UUID})`, 'i'),   // ?key=<uuid> ou ?key=3D<uuid> (= QP-encoded). n8n usa este.
  new RegExp(`\\b(${UUID})\\b`, 'i'),            // uuid solto
  /(eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})/,  // JWT
];

// Só desfaz quebras-de-linha soft do QP (=\r\n). NÃO decodifica =XX (corromperia `=` literal seguido de hex).
const unfoldQP = (s) => s.replace(/=\r?\n/g, '');

export function extractKey(raw) {
  // NÃO striga tags HTML antes: a chave da n8n vem no href de um <a> (?key=...).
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
