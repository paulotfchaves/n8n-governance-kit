# email-worker — captura da license key do n8n

Quando o provisionador chama `POST /rest/license/enterprise/community-registered`, a n8n manda um
email (de `hello@info.n8n.io`) com a **license activation key**. Este Worker recebe esse email
(via Cloudflare Email Routing), extrai a chave e guarda no KV. O provisionador faz poll em `/key`.

## Setup (1x, no SEU domínio)

1. **KV namespace**: `wrangler kv namespace create email_license_keys` → cole o `id` no `wrangler.jsonc`.
2. **Secret de leitura**: `wrangler secret put READ_SECRET` (gere um valor forte). O mesmo valor vai
   na env `LICENSE_WORKER_SECRET` do provisionador.
3. **Deploy**: `wrangler deploy` → anote a URL (`https://...workers.dev`). Vai em `LICENSE_WORKER_URL`.
4. **Email Routing** (dashboard Cloudflare, na zona do seu domínio):
   - Habilite Email Routing + os MX records que ele pede.
   - Regra **catch-all**: `*@<seu-dominio>` → este Worker.
5. **Domínio do owner**: o provisionador cria o owner como `admin@<slug>.equipe-invisivel.app`. Ajuste
   esse domínio (em `railway-provision.mjs` → `setupN8nInstance`) para o domínio que você configurou
   no Email Routing, senão o email da n8n não cai aqui.

## Como o provisionador usa

```
LICENSE_WORKER_URL=https://...workers.dev LICENSE_WORKER_SECRET=<READ_SECRET> \
  node railway-provision.mjs --name "Cliente" --i-confirmed-smoke-tested
```
Sem essas envs, a licença é só **registrada** (não ativada) — a instância funciona normalmente
(community license é non-fatal).

## Contrato

| Endpoint | Auth | Resposta |
|---|---|---|
| `GET /key?addr=<email>` | header `x-api-key: <READ_SECRET>` | `{to, from, license_key, received_at, raw_snippet}` ou 404 |
