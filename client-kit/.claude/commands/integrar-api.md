---
description: Integra qualquer API nova com segurança — pesquisa a doc, cria workflow de teste por rota, testa com pinned data.
argument-hint: "[serviço/API e o que você quer fazer]"
---

# 🔌 /integrar-api — conectar uma API nova (sem abrir o n8n)

Framework pra ligar a operação a **qualquer** API, testando cada rota isolada antes de produção.

## Fluxo (a Nova segue isto)

1. **Pesquisar a doc.** Use a skill **`tech-search`** pra achar a doc oficial da API: autenticação, base URL, e as **rotas** que a operação vai usar (ex: criar pedido, consultar status).
2. **Mapear as rotas.** Liste as rotas necessárias + método + campos de entrada/saída. Confirme com o usuário o que ele quer fazer.
3. **Credenciais.** Rode **`/credenciais <serviço>`** pra receber as chaves e criar a credencial no n8n.
4. **Workflow de teste por rota.** Para cada rota, crie um workflow **inativo** `[Teste] <serviço> <rota>` (gate `ask`) com um HTTP Request node configurado. Nada toca produção.
5. **Pinned data + E2E real.** Pine um payload de exemplo (`prepare_test_pin_data`), rode (`test_workflow`), e confirme com **uma chamada real** à API (validação só conta E2E real — SDK/pin dão falso positivo). Trate timeout e resposta vazia.
6. **Backup + relatório.** Faça backup dos workflows de teste e entregue um resumo: rotas validadas, o que cada uma faz, e o que falta pra entrar em produção (aí é `/promover`).

## Regras
- Consulte `knowledge/apis/` antes — pode já existir mapa da API (Z-API, Nuvemshop, Correios, OpenAI).
- Use as skills n8n (`n8n-mcp-tools-expert`, `n8n-node-configuration`, `n8n-workflow-patterns`).
- Nunca ative em produção daqui — promoção é só via `/promover`.
