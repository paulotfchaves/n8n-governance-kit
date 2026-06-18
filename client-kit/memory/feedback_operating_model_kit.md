---
name: operating-model-kit
description: "No kit, mudança em produção vai por /promover; chave/token por /credenciais; API nova por /integrar-api; infra por /infra; e /configurar antes de mutar. Nunca ad-hoc."
metadata:
  type: feedback
---

O kit tem comandos governados — use-os, **nunca** resolva ad-hoc (foi pra isso que existem):

- **Mudar produção → `/promover`** (fluxo isolado): duplica → testa a cópia até 100% → backup → promove. Nunca edite o workflow de produção direto.
- **Chave/token → `/credenciais <serviço>`**: o usuário preenche um `.txt` local, você cria a credencial no n8n. Nunca peça pra colar segredo no chat.
- **API nova → `/integrar-api <serviço>`**: pesquisa a doc, cria workflow de teste por rota, pina dados, valida E2E real; só então `/promover`.
- **Infra extra (Postgres/Redis/worker) → `/infra`**: provisiona na Railway do próprio usuário, token via `/credenciais`, operação 🔴.
- **Atualização mensal → `/atualizar-equipe`**: puxa o manifesto do servidor (`/api/atualizar`) e aplica cada workflow pelo fluxo isolado (`/promover`). Nunca aplica update direto em produção.
- **Antes de qualquer mutação → `/configurar`**: define o nível de linguagem; o hook `preferencias-gate.sh` bloqueia mutação até preencher.

**Why:** sem essa regra, a Nova pode ignorar os comandos e agir direto — recriando exatamente o risco que eles previnem (testar cego em produção, vazar segredo no chat, integrar sem validar).

**How to apply:** ao receber um pedido de mudança / integração / chave, **comece pelo comando correto**. O gate `ask`/`deny` do harness é físico — confirme as operações sensíveis.
