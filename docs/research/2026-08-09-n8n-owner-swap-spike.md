# Spike: a API interna do n8n permite trocar e-mail e senha do owner?

**Data:** 2026-08-09
**n8n testado:** `n8nio/n8n:latest` → `docker exec n8n-spike n8n --version` = **2.33.7**
**Ambiente:** container Docker local (`n8n-spike`), sem tocar Railway.
**Script:** `control-plane/provisioner/spike-owner-swap.mjs` (verbatim conforme o brief da Task 1)

## Veredito

**VIÁVEL** — dá para trocar e-mail e senha do owner via API interna do n8n 2.33.7, e a API key mintada antes da troca continua válida depois. A assinatura exata que funcionou está na seção "Request shapes confirmados" abaixo.

Há uma ressalva importante de design (não bloqueia o plano, mas afeta a assinatura de `swapOwnerIdentity` na Task 6): **o n8n rotaciona o cookie de sessão (`n8n-auth`) a cada mutação bem-sucedida em `/rest/me` ou `/rest/me/password`** — o JWT tem um claim `hash` derivado dos dados do usuário, e qualquer PATCH em `/me` muda esse hash e invalida cookies anteriores. Isso significa que a troca de e-mail e a troca de senha **não podem reusar o mesmo cookie estático**: cada chamada precisa capturar o `Set-Cookie` da resposta anterior e usá-lo na próxima.

## O que rodou — saída bruta do script literal

Rodando `node control-plane/provisioner/spike-owner-swap.mjs http://localhost:5678` exatamente como especificado no brief (reusando o cookie único capturado em `owner/setup` para todas as chamadas subsequentes, sem rotacionar):

```
OK  owner/setup → HTTP 200 {"data":{... "email":"alias-abc123@example.invalid" ...}}
OK  api-keys (antes da troca) → HTTP 200 {"data":{... "rawApiKey":"eyJhbGci...f1C0" ...}}
OK  PATCH /me (email + currentPassword) → HTTP 200 {"data":{... "email":"cliente-real@example.com" ...}}
FAIL PATCH /me (email sem currentPassword) → HTTP 401 {"status":"error","message":"Unauthorized"}
FAIL PATCH /me/password → HTTP 401 {"status":"error","message":"Unauthorized"}
FAIL GET /me (depois) → HTTP 404 {}
FAIL POST /login (credenciais novas) → HTTP 401 {"code":401,"message":"Wrong username or password. Do you have caps lock on?"}
OK  api-key sobreviveu → HTTP 200
```

Resumo estruturado completo (JSON):

```json
[
  { "name": "owner/setup", "status": 200, "ok": true },
  { "name": "api-keys (antes da troca)", "status": 200, "ok": true },
  { "name": "PATCH /me (email + currentPassword)", "status": 200, "ok": true },
  { "name": "PATCH /me (email sem currentPassword)", "status": 401, "ok": false,
    "body": { "status": "error", "message": "Unauthorized" } },
  { "name": "PATCH /me/password", "status": 401, "ok": false,
    "body": { "status": "error", "message": "Unauthorized" } },
  { "name": "GET /me (depois)", "status": 404, "ok": false, "body": {} },
  { "name": "POST /login (credenciais novas)", "status": 401, "ok": false,
    "body": { "code": 401, "message": "Wrong username or password. Do you have caps lock on?" } },
  { "name": "api-key pos-troca", "status": 200, "ok": true }
]
```

À primeira vista isso parece **INVIÁVEL**: só a troca de e-mail (com `currentPassword`) retornou 2xx; a troca de senha, o "quem sou eu" e o login com credenciais novas falharam. Mas os 3 critérios do brief para "seguir o plano" além da troca de e-mail não bateram **por causa de um detalhe do script literal**, não por limitação da API — ver investigação abaixo.

## Investigação do porquê (root cause dos FAILs)

O script literal do brief reusa o **mesmo cookie** (`su.cookie`, capturado em `owner/setup`) para todas as chamadas subsequentes. Ele lê `setCookie` de cada resposta em `rest()`, mas **descarta** esse valor — nunca reatribui à variável `cookie` usada nas chamadas seguintes.

Investigação manual com `curl -v` contra o mesmo container confirmou:

1. **`PATCH /rest/me` (troca de e-mail) retorna um `Set-Cookie` novo na resposta**, mesmo em 200 OK:
   ```
   < HTTP/1.1 200 OK
   < Set-Cookie: n8n-auth=eyJhbGci...hash":"eCyD1y23WF"...; HttpOnly; Secure; SameSite=Lax
   ```
   O cookie antigo (da sessão de `owner/setup`) fica inválido a partir daí — por isso a 2ª chamada `PATCH /me (email sem currentPassword)`, que reusa o cookie antigo, recebe `401 Unauthorized`.

2. Login com o e-mail novo + a **senha antiga** (`cliente-real@example.com` / `A9spikeSeed01z`) funciona (`200`), confirmando que a troca de e-mail realmente persistiu — o cookie é que ficou obsoleto, não a mudança de e-mail:
   ```
   POST /rest/login {"emailOrLdapLoginId":"cliente-real@example.com","password":"A9spikeSeed01z"} → 200
   ```

3. Usando o cookie **fresco** dessa nova sessão, `PATCH /rest/me/password` com `{ currentPassword: "A9spikeSeed01z", newPassword: "Escolhida99" }` retorna **200**:
   ```json
   {"data":{"success":true}}
   ```
   E **também** rotaciona o cookie de novo (mesmo padrão de `Set-Cookie`).

4. Login com e-mail novo + **senha nova** (`cliente-real@example.com` / `Escolhida99`) → **200**. Login com a senha antiga → **401** (esperada, confirma que a senha realmente trocou).

5. `GET /rest/me` retorna **404 sempre**, independente de autenticação — não existe essa rota no n8n 2.33.7 (`Cannot GET /rest/me`). A rota de "quem sou eu" correta é `GET /rest/login`, que com um cookie válido retorna 200 com os dados do usuário atual. O `FAIL GET /me (depois) → 404` do script literal é um erro de nome de rota no brief, não uma falha de autorização.

6. A API key mintada antes de qualquer troca (`X-N8N-API-KEY`, audience `public-api`) continuou autenticando em `GET /api/v1/workflows?limit=1` (**200**) em **todas** as etapas — antes da troca de e-mail, depois da troca de e-mail, e depois da troca de senha. A API key não é afetada pela rotação do cookie de sessão (ela vive em um JWT próprio, assinado por `sub`/`aud`, sem o claim `hash` de sessão).

## Request shapes confirmados (fonte de verdade para Task 6)

**Troca de e-mail** — `PATCH /rest/me`
```
Cookie: <cookie da sessão atual — de owner/setup ou de um login recente>
Content-Type: application/json

{
  "email": "<novo e-mail>",
  "firstName": "Admin",
  "lastName": "Loja",
  "currentPassword": "<senha atual>"
}
```
→ `200 OK`. **`currentPassword` é obrigatório** — a variante sem `currentPassword` falha (mas com `401 Unauthorized`, porque nesse teste o cookie já estava obsoleto pela rotação da chamada anterior; não foi isolado se a ausência de `currentPassword` sozinha causaria um erro diferente, ex. `400`). A resposta traz um **`Set-Cookie` novo** que precisa substituir o cookie anterior nas chamadas seguintes.

**Troca de senha** — `PATCH /rest/me/password`
```
Cookie: <cookie ROTACIONADO retornado pela chamada de troca de e-mail>
Content-Type: application/json

{
  "currentPassword": "<senha ainda válida no momento desta chamada>",
  "newPassword": "<senha nova>"
}
```
→ `200 OK`, body `{"data":{"success":true}}`. Também rotaciona o cookie de novo.

**Confirmação de login** — `POST /rest/login`
```
{ "emailOrLdapLoginId": "<novo e-mail>", "password": "<senha nova>" }
```
→ `200 OK` com as credenciais novas; `401` com as antigas.

**API key** — sobrevive à troca inteira. `GET /api/v1/api-keys` a chave criada antes da troca segue funcionando em `GET /api/v1/workflows` com `X-N8N-API-KEY` em todas as etapas testadas.

## Implicação para a assinatura da Task 6

A assinatura proposta no plano, `swapOwnerIdentity(n8nUrl, cookie, { currentPassword, newEmail, newPassword })`, assume um único cookie estático — isso **não** funciona de forma confiável porque cada PATCH rotaciona o cookie. A implementação real precisa:

1. Fazer `PATCH /me` com o cookie recebido, capturar o `Set-Cookie` da resposta.
2. Usar esse cookie **novo** (não o original) na chamada `PATCH /me/password`.
3. Opcionalmente, confirmar com `POST /login` usando as credenciais novas (não precisa do cookie).
4. A API key pública, se já mintada, não precisa ser re-emitida.

Isso é uma nota de design para quem implementar a Task 6 — não um bloqueio à viabilidade.

## Arquivos

- `control-plane/provisioner/spike-owner-swap.mjs` — script do spike, verbatim conforme o brief.
- Este arquivo.
