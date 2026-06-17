# email-worker — captura da license key do n8n

Quando o provisionador chama `POST /rest/license/enterprise/community-registered`, a n8n manda um
email (de `hello@info.n8n.io`) com a **license activation key** para o owner email da instância
(`<slug>-<rand>@<SEU_DOMINIO>`). Este Worker recebe esse email via **Cloudflare Email Routing**,
extrai a chave e guarda no KV. O provisionador faz poll em `/key` e ativa a licença.

## ⚠️ Antes de tudo: escolha do domínio

O catch-all `*@<dominio>` **intercepta TODO email daquele domínio** e entrega ao Worker (que NÃO
reencaminha). Então **dedique um domínio só pra captura** — um que você NÃO use para email real.
Tendo `<SEU-DOMINIO>` e `<SEU-DOMINIO>`: guarde um pra marca/email e use o outro só aqui.
(Recomendado: capturar em `<SEU-DOMINIO>`, manter `<SEU-DOMINIO>` livre.)

O domínio escolhido vai em **2 lugares**: o catch-all do Email Routing E a env `N8N_OWNER_EMAIL_DOMAIN`
do provisionador (pra n8n criar o owner nesse domínio).

## ✅ Status (2026-06-17) — já feito (eu)

Conta correta: **<CONTA-CLOUDFLARE>** (`<CF-ACCOUNT-ID>…`) — onde mora `<SEU-DOMINIO>`. (Deploy inicial foi
por engano na conta <CONTA-CLOUDFLARE>; corrigido e a errada foi limpa.)

- KV `equipe_invisivel_email_keys` (`4982f3dc…`) na conta certa, bindado no `wrangler.jsonc`.
- Worker **deployado** com custom domain: **`https://ei-license.<SEU-DOMINIO>`** (vivo: auth→401/404 ok).
- `READ_SECRET` setado; provisionador pronto em `control-plane/.env` (gitignored, 3 envs).

**Pendente (só no dashboard, depende de você):** Email Routing já está **Enabled** em `<SEU-DOMINIO>`;
falta a regra **catch-all** (aba *Routing rules*) → *Send to a Worker* → `equipe-invisivel-email-license`
(agora aparece no dropdown, pois está na conta certa).

## Passo a passo (referência / reprodução)

**0. Domínio no Cloudflare**
   - O domínio de captura precisa estar na sua conta Cloudflare (nameservers apontando pra CF).
   - `<CONTA-GITHUB>` / conta `<CF-ACCOUNT-ID>`.

**1. KV namespace**
```bash
cd control-plane/onboarding/email-worker
wrangler kv namespace create email_license_keys
# cole o "id" retornado no wrangler.jsonc (campo id)
```

**2. Secret de leitura** (o provisionador usa pra ler o /key)
```bash
openssl rand -hex 24            # gere e guarde este valor
wrangler secret put READ_SECRET # cole o valor acima
```

**3. Deploy do worker**
```bash
wrangler deploy
# anote a URL: https://equipe-invisivel-email-license.<subdominio>.workers.dev
```

**4. Email Routing (dashboard Cloudflare → seu domínio de captura → Email)**
   - Habilite **Email Routing** e adicione os MX records que ele pedir (route1/2/3.mx.cloudflare.net).
   - Crie a regra **catch-all**: `*@<seu-dominio>` → **Send to Worker** → `equipe-invisivel-email-license`.
   - Status deve ficar "enabled".

**5. Conecte ao provisionador** (envs ao rodar `railway-provision.mjs` ou no `server.mjs`)
```bash
export LICENSE_WORKER_URL="https://equipe-invisivel-email-license.<subdominio>.workers.dev"
export LICENSE_WORKER_SECRET="<o READ_SECRET do passo 2>"
export N8N_OWNER_EMAIL_DOMAIN="<seu-dominio-de-captura>"   # ex: <SEU-DOMINIO>
```
Sem essas 3 envs, a licença é só **registrada** (não ativada) — a instância funciona igual
(community license é non-fatal).

**6. Teste end-to-end** (rápido, sem provisionar n8n)
```bash
# manda um email de teste pro domínio e confere se o worker capturou:
curl -s -H "x-api-key: $LICENSE_WORKER_SECRET" \
  "$LICENSE_WORKER_URL/key?addr=teste@<seu-dominio>"
# 404 = ainda não chegou nada; mande um email pra teste@<seu-dominio> e repita → deve virar JSON com o conteúdo.
```

## Contrato

| Endpoint | Auth | Resposta |
|---|---|---|
| `GET /key?addr=<email>` | header `x-api-key: <READ_SECRET>` | `{to, from, license_key, received_at, raw_snippet}` ou 404 |
