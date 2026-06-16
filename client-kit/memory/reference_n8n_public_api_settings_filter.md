---
name: reference-n8n-public-api-settings-filter
description: "n8n public REST API PUT /workflows rejects certain settings keys (binaryMode, availableInMCP). Filter settings before update or you get HTTP 400."
metadata: 
  node_type: memory
  type: reference
  originSessionId: ab4128a4-1c14-4020-9dda-7c87ca933572
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# n8n public API PUT /workflows: filter `settings` to allowed keys

When updating a workflow via the n8n **public REST API** (`PUT /api/v1/workflows/{id}`), the `settings` object must contain ONLY the API-schema-allowed keys. Sending the settings you got back from `GET` verbatim can fail with:

`HTTP 400: {"message":"request/body/settings must NOT have additional properties"}`

Culprit keys that GET returns but PUT rejects: **`binaryMode`, `availableInMCP`** (and possibly others the UI sets). Allowed keys (safe set): `executionOrder, errorWorkflow, timezone, saveDataErrorExecution, saveDataSuccessExecution, saveManualExecutions, saveExecutionProgress, executionTimeout`.

**How to apply:** before every PUT, filter:
```python
ALLOWED={'executionOrder','errorWorkflow','timezone','saveDataErrorExecution','saveDataSuccessExecution','saveManualExecutions','saveExecutionProgress','executionTimeout'}
clean = {k:v for k,v in (wf.get('settings') or {}).items() if k in ALLOWED}
```
Send `{name, nodes, connections, settings: clean}` only. (Dropping `availableInMCP` disables MCP access for that workflow; re-enable via a separate PUT with `availableInMCP:true` if you need MCP get_execution/execute on it — that path DOES accept it.) Discovered 2026-05-29 migrating the Isaque prod orchestrator. Note: `mcp__n8n-native__update_workflow` (SDK code) doesn't hit this — only the raw public API does. Related: [[reference-n8n-native-get-execution-node-data]].
