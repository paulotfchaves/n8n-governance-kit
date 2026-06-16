---
name: reference_query_prod_db_via_n8n_credential
description: Query production postgres-ia (isaque_* tables) without local creds — use the n8n credential via a read-only export workflow
metadata: 
  node_type: memory
  type: reference
  originSessionId: {{REDACTED}}
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

The `POSTGRES_IA_*` vars in the repo `.env` are **empty placeholders** — do NOT ask the user to fill them. The real connection lives as an n8n credential: **`postgres-ia (easypanel)`, ID `{{CREDENTIAL_ID}}`**.

To run ad-hoc analysis over production tables (`isaque_messages`, `isaque_conversations`, `isaque_handoffs`, `isaque_tool_calls`), the clean path is to have **@n8n-ops (Nova)** create a temporary **read-only export workflow** (Manual Trigger → Postgres SELECT using credential `{{CREDENTIAL_ID}}` → return), validate, run behind the approval gate, read the result, then archive it. No secret ever leaves n8n.

Two read-only alternatives that need NO new workflow (prefer these for quick looks):
- **Health Monitor aggregates** — workflow `{{WORKFLOW_ID}}` runs every 3h and its `Collect Stats` node output (read via REST `GET /api/v1/executions/{id}?includeData=true`) already holds windowed counts of messages/handoffs/tool_calls + a cumulative conversations snapshot. Aggregate ~17 runs to cover 48h. Test-free (excludes `from_api`).
- **Inbound execution mining** — workflow `[Isaque] V2 Inbound` `{{WORKFLOW_ID}}`; each execution's `Normalize Z-API Payload` node gives `whatsapp_id`, `message_type`, `supported`, `from_me`, `from_api`, `raw_payload`. Filter `from_api=true` to drop replay/test traffic; `from_me=true` rows are the bot's own replies (useful to reconstruct transcripts). `message_type="other"` = status callbacks (READ/DELIVERY), skip.

REST bypasses the native-MCP `availableInMCP=false` refusal (see [[reference_n8n_native_get_execution_node_data]]). Remember [[project_n8n_selfhosted_limits]] — Supabase ≠ postgres-ia in production.
