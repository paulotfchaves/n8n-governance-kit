---
name: operating-model-kit
description: "In the kit, production changes go via /promover; keys/tokens via /credenciais; new APIs via /integrar-api; infrastructure via /infra; and /configurar before mutating. Never ad-hoc."
metadata:
  type: feedback
---

The kit has governed commands — use them, **never** resolve things ad-hoc (that's what they exist for):

- **Change production → `/promover`** (isolated flow): duplicate → test the copy to 100% → backup → promote. Never edit the production workflow directly.
- **Key/token → `/credenciais <service>`**: the user fills in a local `.txt` file, you create the credential in n8n. Never ask to paste the secret in chat.
- **New API → `/integrar-api <service>`**: research the docs, create a test workflow per route, pin data, validate real E2E; then `/promover`.
- **Extra infrastructure (Postgres/Redis/worker) → `/infra`**: provision on the user's own Railway, token via `/credenciais`, 🔴 operation.
- **Monthly update → `/atualizar-equipe`**: pulls the server manifest (`/api/atualizar`) and applies each workflow through the isolated flow (`/promover`). Never applies updates directly to production.
- **Before any mutation → `/configurar`**: sets the language level; the `preferencias-gate.sh` hook blocks mutation until filled.

**Why:** without this rule, the agent can ignore the commands and act directly — recreating exactly the risks they prevent (blind-testing in production, leaking secrets in chat, integrating without validation).

**How to apply:** when receiving a change / integration / key request, **start with the correct command**. The `ask`/`deny` harness gate is physical — confirm sensitive operations.
