---
description: Pede as chaves/tokens de uma integração via .txt, você preenche, e a Nova cria a credencial no n8n.
argument-hint: "[serviço, ex: zapi | openai | nuvemshop]"
---

# 🔑 /credenciais — intake seguro de chaves

Para integrar um serviço (Z-API, OpenAI, etc.) o n8n precisa das chaves dele. Você **nunca** cola chave no chat — você preenche um arquivo `.txt` local, e a Nova cria a credencial no n8n por você.

## Fluxo (a Nova segue isto)

1. **Gerar o template.** Para o serviço pedido (`$ARGUMENTS`), descubra os campos da credencial via `mcp__n8n-api__n8n_get_credential_schema` e grave `credenciais/<serviço>.txt` com:
   - uma linha `CAMPO: ` por campo (vazia, pro usuário preencher);
   - um bloco `# Como obter:` com o passo-a-passo **no nível de linguagem do `preferencias.json`**.
   ```
   # Credencial: <serviço>  — preencha à direita de cada CAMPO e me avise "pronto".
   API_KEY:
   BASE_URL:
   # Como obter: ...
   ```
2. **Pedir o preenchimento.** Diga: *"Abra `credenciais/<serviço>.txt`, cole os valores depois dos `:` e me diga **pronto**."* Aguarde.
3. **Ler + criar.** Quando a pessoa disser pronto, leia o `.txt`, monte os dados conforme o schema e crie via `mcp__n8n-api__n8n_create_credential` (gate `ask` — mostre o que vai criar). 
4. **Zerar o segredo.** Apague os **valores** do `.txt` (deixe os rótulos) ou mova pra `credenciais/_done/<serviço>.txt`. Confirme: *"Credencial `<serviço>` criada no n8n; apaguei o valor do arquivo."*

## Regras
- `credenciais/` é **gitignored** — nunca commita, nunca sai da máquina do usuário.
- Nunca peça pra colar a chave no chat. Nunca logue o valor.
- Se faltar um campo, peça só o que falta (não recomece do zero).
