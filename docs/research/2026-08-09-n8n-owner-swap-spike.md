# Spike: a API interna do n8n permite trocar e-mail e senha do owner?

**Data:** 2026-08-09
**n8n testado:** `n8nio/n8n:latest` → `docker exec n8n-spike n8n --version` = **2.33.7**
**Ambiente:** container Docker local (`n8n-spike`), sem tocar Railway.
**Script:** `control-plane/provisioner/spike-owner-swap.mjs` — corrigido pós-review (rotação de cookie entre chamadas, rota `GET /rest/login` no lugar de `GET /rest/me`, e um bloco de veredito explícito com os 4 critérios do spike).

**Nota:** o script foi corrigido após o review desta task — a versão original, verbatim conforme o brief, tinha um bug de não-rotação de cookie que produzia 3 falsos `FAIL`. A saída registrada abaixo em "O que rodou" já é da versão corrigida; ver registro interno da sessão de execução para o detalhe da correção.

## Veredito

**VIÁVEL** — dá para trocar e-mail e senha do owner via API interna do n8n 2.33.7, e a API key mintada antes da troca continua válida depois. A assinatura exata que funcionou está na seção "Request shapes confirmados" abaixo.

Há uma ressalva importante de design (não bloqueia o plano, mas afeta a assinatura de `swapOwnerIdentity` na Task 6): **o n8n rotaciona o cookie de sessão (`n8n-auth`) a cada mutação bem-sucedida em `/rest/me` ou `/rest/me/password`** — o JWT tem um claim `hash` derivado dos dados do usuário, e qualquer PATCH em `/me` muda esse hash e invalida cookies anteriores. Isso significa que a troca de e-mail e a troca de senha **não podem reusar o mesmo cookie estático**: cada chamada precisa capturar o `Set-Cookie` da resposta anterior e usá-lo na próxima.

## O que rodou — saída da versão corrigida do script (pós-review)

O script original (o "verbatim conforme o brief" citado acima) tinha um bug: capturava o `Set-Cookie` rotacionado de cada resposta em `rest()`, mas o chamador nunca reatribuía esse valor às chamadas seguintes — todas reusavam o cookie estático de `owner/setup`. Isso produzia 3 falsos `FAIL` (diagnóstico completo na seção "Investigação do porquê" abaixo). O script foi corrigido: rotação de cookie explícita entre chamadas, `GET /rest/login` no lugar da rota inexistente `GET /rest/me`, e um bloco de veredito explícito para os 4 critérios do spike.

Rodando `node control-plane/provisioner/spike-owner-swap.mjs http://localhost:5678` (versão corrigida) contra um container Docker `n8n-spike` novo (`n8nio/n8n`, versão confirmada `2.33.7` via `docker exec n8n-spike n8n --version`):

```
OK  owner/setup → HTTP 200 {"data":{"createdAt":"2026-08-10T01:21:05.863Z","id":"1d759ca0-3dca-4294-9395-df118917a39f","email":"alias-abc123@example.invalid",...}}
OK  api-keys (antes da troca) → HTTP 200 {"data":{"updatedAt":"2026-08-10T01:21:15.434Z",...,"rawApiKey":"eyJhbGci...FQrM",...}}
OK  PATCH /me (email + currentPassword) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
OK  PATCH /me (email sem currentPassword) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
    ↑ Este 200 é um no-op: o e-mail já estava no valor-alvo após a chamada anterior (com currentPassword). Não demonstra que o campo é opcional — a prova está no probe isolado (seção "Request shapes confirmados" abaixo).
OK  PATCH /me/password → HTTP 200 {"data":{"success":true}}
OK  GET /login (quem sou eu, depois) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
OK  POST /login (credenciais novas) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
OK  api-key sobreviveu → HTTP 200
```

(Corpos truncados a 300 caracteres — isso é o próprio script fazendo `JSON.stringify(r.j).slice(0, 300)` no `rec()`, não uma edição deste documento.)

Veredito impresso pelo próprio script:

```
--- VEREDITO ---
✅ troca de e-mail retorna 2xx
✅ troca de senha retorna 2xx
✅ login com e-mail e senha NOVOS retorna 2xx
✅ API key mintada ANTES da troca ainda autentica em /api/v1/workflows

🎉 VIÁVEL — os 4 critérios passaram
```

`process.exit(0)`. Os 4 critérios do spike passam. O script também imprime um `--- RESUMO ---` com o JSON estruturado completo e sem truncamento (inclui as listas completas de `globalScopes` de cada usuário, ~700 linhas) — **omitido aqui por tamanho**; rodar o script reproduz esse dump.

Os `FAIL`s da execução anterior (troca de senha 401, `GET /me` 404, login novo 401) eram artefato do bug de cookie do script — não limitação da API. A investigação abaixo, feita com `curl -v` manual contra o mesmo container durante o review, foi o que revelou a causa raiz e orientou a correção.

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
→ `200 OK`. **`currentPassword` é obrigatório** — confirmado por um probe isolado (`control-plane/provisioner/probe-currentpassword-me.mjs`, ver registro interno da sessão de execução seção "Fix 2") que controlou as duas variáveis que os runs anteriores deste spike não isolavam: cookie sempre recém-rotacionado (nunca reusado de uma chamada antiga) e e-mail-alvo sempre genuinamente diferente do e-mail atual da conta (nunca um no-op). Com esses controles, `PATCH /rest/me` sem `currentPassword` retorna **`400 Bad Request`** com `{"code":400,"message":"Current password is required to change email"}` — reproduzido em 2 execuções independentes contra instâncias n8n 2.33.7 novas. (Nota: os runs anteriores deste spike registraram um `401` para essa variante, mas por causa de um cookie obsoleto, não da ausência do campo — ver investigação acima; o `400` medido pelo probe isolado é a evidência real do comportamento do campo.) A resposta bem-sucedida traz um **`Set-Cookie` novo** que precisa substituir o cookie anterior nas chamadas seguintes.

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

**API key** — sobrevive à troca inteira. A chave criada antes da troca segue funcionando em `GET /api/v1/workflows` com `X-N8N-API-KEY` em todas as etapas testadas.

## Implicação para a assinatura da Task 6

A assinatura proposta no plano, `swapOwnerIdentity(n8nUrl, cookie, { currentPassword, newEmail, newPassword })`, assume um único cookie estático — isso **não** funciona de forma confiável porque cada PATCH rotaciona o cookie. A implementação real precisa:

1. Fazer `PATCH /me` com o cookie recebido, capturar o `Set-Cookie` da resposta.
2. Usar esse cookie **novo** (não o original) na chamada `PATCH /me/password`.
3. Opcionalmente, confirmar com `POST /login` usando as credenciais novas (não precisa do cookie).
4. A API key pública, se já mintada, não precisa ser re-emitida.

Isso é uma nota de design para quem implementar a Task 6 — não um bloqueio à viabilidade.

A assinatura proposta já **envia** `currentPassword` em `PATCH /rest/me` — a variante que este spike comprova retornar `200 OK`. O achado de que `currentPassword` é obrigatório (400 sem ele) não muda nada na implementação da Task 6; ele só corrige uma afirmação deste note que antes não tinha sido testada de forma isolada.

## Arquivos

- `control-plane/provisioner/spike-owner-swap.mjs` — script do spike, corrigido pós-review (rotação de cookie, rota `GET /rest/login`, veredito explícito). Ver registro interno da sessão de execução.
- `control-plane/provisioner/probe-currentpassword-me.mjs` — probe isolado pós-re-review que resolve se `currentPassword` é obrigatório em `PATCH /rest/me`. Ver registro interno da sessão de execução seção "Fix 2".
- Este arquivo.
