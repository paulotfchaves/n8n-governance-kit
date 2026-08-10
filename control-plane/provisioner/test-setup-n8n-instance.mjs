// test-setup-n8n-instance.mjs — fase licenca + troca de identidade do owner.
// A fase licenca precisa refletir licenseActivated, não ser verde fixa. E os três desfechos da troca de
// identidade (mais o caminho de throw do fetch) precisam ser exercitados: `n8nRest` não é injetável, mas
// chama o `fetch` GLOBAL — stubar `globalThis.fetch` cobre tudo sem mudar nenhuma assinatura de produção.
// Roda: node control-plane/provisioner/test-setup-n8n-instance.mjs
import { licensePhaseStatus, setupN8nInstance } from './railway-provision.mjs';

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };

t('licença ativada → done', licensePhaseStatus(true) === 'done');
t('licença não ativada → skipped, não done', licensePhaseStatus(false) === 'skipped');

// ---------------------------------------------------------------------------
// troca de identidade do owner — os 3 desfechos + o throw de rede
// ---------------------------------------------------------------------------
const USER_EMAIL = 'joao.silva@empresa.com.br';
const USER_PW = 'Escolhida99';
const DOMAIN = 'equipe-invisivel.app';

const reply = (status, body = {}, cookie = null) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (h) => (h.toLowerCase() === 'set-cookie' ? cookie : null) },
  json: async () => body,
});

// `swap` decide só o que acontece nas duas chamadas da troca; todo o resto do setup responde 2xx,
// então cada caso isola exatamente a metade que falha.
function stubFetch(swap) {
  return async (url, init = {}) => {
    const path = String(url).split('/rest')[1] || '';
    const method = init.method || 'GET';
    if (path === '/owner/setup') return reply(200, {}, 'n8n-auth=T0');
    if (path === '/api-keys/scopes') return reply(200, { data: ['workflow:read'] });
    if (path === '/api-keys') return reply(200, { data: { rawApiKey: 'API-KEY' } });
    if (path === '/mcp/settings') return reply(200, {});
    if (path === '/mcp/api-key') return reply(200, { data: { apiKey: 'MCP-TOKEN' } });
    if (path.startsWith('/license')) return reply(200, {});
    if (method === 'PATCH' && path === '/me') return swap.me();
    if (method === 'PATCH' && path === '/me/password') return swap.pw();
    return reply(404, {});
  };
}

const ok2xx = () => reply(200, {}, 'n8n-auth=T1');
const run = async (swap) => {
  const real = globalThis.fetch;
  globalThis.fetch = stubFetch(swap);
  const logs = [];
  try {
    const r = await setupN8nInstance('https://x.up.railway.app', 'loja', {
      ownerEmail: USER_EMAIL, ownerPassword: USER_PW, ownerDomain: DOMAIN, log: (m) => logs.push(m),
    });
    return { r, logs, threw: null };
  } catch (e) {
    return { r: null, logs, threw: e };
  } finally {
    globalThis.fetch = real; // nunca deixa o stub vazar para os testes seguintes
  }
};

// 1) as duas metades passam → login é o e-mail do usuário, sem senha a devolver
{
  const { r } = await run({ me: ok2xx, pw: ok2xx });
  t('swap ok: devolve o e-mail do usuário', r.ownerEmail === USER_EMAIL);
  t('swap ok: não devolve senha (a do usuário já vale)', r.ownerPassword === null);
}

// 2) e-mail trocou, senha não → e-mail do usuário + senha GERADA (é a que abre a instância)
{
  const { r, logs } = await run({ me: ok2xx, pw: () => reply(400, {}) });
  t('swap parcial: devolve o e-mail do usuário', r.ownerEmail === USER_EMAIL);
  t('swap parcial: devolve a senha gerada, não a escolhida',
    typeof r.ownerPassword === 'string' && r.ownerPassword.length > 8 && r.ownerPassword !== USER_PW);
  t('swap parcial: falha vai para o log', logs.some((m) => m.includes('email=true') && m.includes('senha=false')));
}

// 3) nenhuma metade trocou → credencial gerada intacta (idêntico ao caminho pago)
{
  const { r } = await run({ me: () => reply(400, {}), pw: ok2xx });
  t('swap falho: devolve o e-mail gerado (alias), não o do usuário',
    r.ownerEmail !== USER_EMAIL && r.ownerEmail.endsWith(`@${DOMAIN}`));
  t('swap falho: devolve a senha gerada', typeof r.ownerPassword === 'string' && r.ownerPassword !== USER_PW);
}

// 4) REGRESSÃO (o bug que este ciclo fecha): fetch LANÇA no meio da troca. Antes, a exceção escapava de
// `swapOwnerIdentity` até o catch de `provision()`, que deleta o projeto — 12 min de trabalho e uma
// licença community já consumida, perdidos. Agora precisa degradar igual ao caso 3, sem exceção alguma.
{
  const boom = () => { throw new TypeError('fetch failed'); };
  const { r, threw, logs } = await run({ me: boom, pw: boom });
  t('fetch lançando: NENHUMA exceção escapa de setupN8nInstance', threw === null);
  t('fetch lançando: degrada para a credencial gerada (projeto sobrevive)',
    !!r && r.ownerEmail !== USER_EMAIL && r.ownerEmail.endsWith(`@${DOMAIN}`) && typeof r.ownerPassword === 'string');
  t('fetch lançando: chaves do projeto continuam válidas', !!r && r.apiKey === 'API-KEY' && r.mcpToken === 'MCP-TOKEN');
  t('fetch lançando: falha de rede aparece no log', logs.some((m) => m.includes('rede') && m.includes('fetch failed')));
}

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`}`);
process.exit(fails === 0 ? 0 : 1);
