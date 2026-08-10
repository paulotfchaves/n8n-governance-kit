---
description: Integrates any new API safely — researches the docs, creates a per-route test workflow, tests with pinned data.
argument-hint: "[service/API and what you want to do]"
---

# 🔌 /integrar-api — connect a new API (without opening n8n)

Framework for connecting the operation to **any** API, testing each route in isolation before production.

## Flow (Nova follows this)

1. **Research the docs.** Use the **`tech-search`** skill to find the API's official documentation: authentication, base URL, and the **routes** the operation will use (e.g. create order, check status).
2. **Map the routes.** List the required routes + method + input/output fields. Confirm with the user what they want to do.
3. **Credentials.** Run **`/credenciais <service>`** to receive the keys and create the credential in n8n.
4. **Per-route test workflow.** For each route, create an **inactive** workflow `[Test] <service> <route>` (gate `ask`) with a configured HTTP Request node. Nothing touches production.
5. **Pinned data + real E2E.** Pin an example payload (`prepare_test_pin_data`), run it (`test_workflow`), and confirm with **a real API call** (validation only counts as real E2E — SDK/pin give false positives). Handle timeout and empty response.
6. **Backup + report.** Back up the test workflows and deliver a summary: validated routes, what each does, and what is still needed to go to production (that is `/promover`).

## Rules
- Check `knowledge/apis/` first — an API map may already exist (Z-API, Nuvemshop, Correios, OpenAI).
- Use the n8n skills (`n8n-mcp-tools-expert`, `n8n-node-configuration`, `n8n-workflow-patterns`).
- Never activate in production from here — promotion is only via `/promover`.
