---
name: reference-n8n-native-get-execution-node-data
description: How to inspect n8n node-level I/O (tool/agent inputs & outputs) when debugging — which MCP tool actually returns runData and how to handle huge results.
metadata: 
  node_type: memory
  type: reference
  originSessionId: ab4128a4-1c14-4020-9dda-7c87ca933572
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# Inspecting n8n node I/O for debugging — use n8n-native, not n8n-api

`mcp__n8n-native__get_execution` with **`includeData:true`** returns the full `data.resultData.runData` (every node's inputs/outputs). This is the way to see what a langchain tool returned, what the agent emitted, etc. Use `nodeNames:[...]` to scope and avoid overflow.

**Important correction:** the 2026-05-28 handoff claimed "get_execution returns NO node data — hard blocker." That was true only for `mcp__n8n-api__n8n_get_execution`. The **native** variant DOES return node data. Don't escalate to "must inspect in the n8n UI" before trying `n8n-native` get_execution + includeData.

**How to apply:**
- Find the execution: `mcp__n8n-native__search_executions` (by `workflowId`, optional `status`/time filters). For a webhook chain, get the parent inbound execution first; its node outputs carry `metadata.subExecution.{executionId,workflowId}` so you can walk into orchestrator → formatter → helper sub-executions.
- Large runData overflows the tool result and gets saved to a file — probe with `jq 'keys'`/`jq -c '.data.resultData.runData["Node Name"]'` rather than Read. Scope with `nodeNames` to keep it inline.
- To find a sub-execution id without dumping everything: read the parent node's output `metadata.subExecution`.

Related: [[feedback-deterministic-over-ai-propagation]], [[feedback-n8n-real-e2e-validation-only]].
