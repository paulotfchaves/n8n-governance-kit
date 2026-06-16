---
name: project-isaque-health-monitor
description: "The [Isaque] Tool Health Monitor (3h) n8n workflow — every-3h anomaly digest across all tools with conditional WhatsApp alert. Reach for this when touching health monitoring, the health_reports table, or the monitor's 2-agent design."
metadata: 
  node_type: memory
  type: project
  originSessionId: 3d0dab14-b353-49ff-84bc-95299663c4da
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# Isaque Tool Health Monitor (3h) — live 2026-06-01

Workflow `{{WORKFLOW_ID}}` "[Isaque] Tool Health Monitor (3h)", active, schedule every 3h, errorWorkflow={{WORKFLOW_ID}}.

Flow: Schedule 3h → **Ensure Table** (CREATE TABLE IF NOT EXISTS public.isaque_health_reports) → **Collect Stats** (one Postgres `json_build_object` query over isaque_tool_calls / isaque_handoffs / isaque_messages / isaque_conversations, last 3h, cred `{{CREDENTIAL_ID}}`) → **Agent 1 "Per-Tool Analysis"** (chainLlm + lmChatOpenAi gpt-5-mini, cred `{{CREDENTIAL_ID}}`) → **Agent 2 "Anomaly Verdict"** (chainLlm, returns JSON {has_anomaly,severity,report_md,alert_message}) → **Parse Verdict** (code: robust JSON parse + builds INSERT sql) → **Save Report** (always) → **IF Anomaly?** → **Z-API Alert** (send-text to {{TENANT_PHONE}}, cred `{{CREDENTIAL_ID}}`, onError continue, fullResponse on).

Anomaly = any tool_calls status=error; image_health not_found/null_pid/errors>0; any errors row; abnormal volume drop. Reports saved EVERY run; alert only on anomaly.

To enable image health here, added a non-blocking `isaque_tool_calls` log node to the by-id image resolver `{{WORKFLOW_ID}}` (tool_name='send_product_image', input={product_id}, output={found,image_url}).

GOTCHAS learned: (1) n8n chainLlm `text` must START with `=` for `{{ }}` to evaluate — `={{ }}` mid-string is treated literally (Agent 1 first got an empty placeholder). (2) Workflows created via REST are NOT availableInMCP and the public PUT can't set that flag (memory [[reference-n8n-public-api-settings-filter]]); to test a schedule-only workflow, add a temporary webhook trigger, fire it, then remove it (no REST run endpoint — /run and /execute return 405). (3) Existing `[Isaque] Error Handler` ({{WORKFLOW_ID}}) already logs errors to isaque_tool_calls AND real-time-alerts the same UK number on workflow errors — the monitor is the periodic semantic digest on top.

## False-positive class fixed (2026-06-02)

Exec 395923 (00:00 BRT / 03:00 UTC) flagged `has_anomaly=true medium`: "handoffs_total=0 mas 21 conversas handed_off". This is a FALSE POSITIVE by design — `Collect Stats` counts `handoffs_total` over the **last-3h window** but `conversations.handed_off` is a **cumulative all-time state snapshot** (no window; `closed=0` ever confirms it). Comparing them is meaningless (0 new handoffs overnight + 21 standing parked convos = normal). The alert DID fire correctly (Z-API 200) — the bug was the verdict, not the plumbing. Root cause: Agent 2's anomaly criteria never listed this comparison; the LLM went off-script (Agent 1 also emitted "conversations — ANOMALIA").

Fix (REST PUT, backup `workflows/{{WORKFLOW_ID}}__...__2026-06-02T14-15-43Z.json`): (a) query — additive scope markers: `conversations.scope='cumulative_all_time_snapshot_no_window'` + top-level `metric_scopes`; (b) BOTH chainLlm prompts — explicit negative rule forbidding the handoffs_3h × conversations-cumulative comparison. Lesson: any health digest mixing windowed event-counts with cumulative state-counts WILL false-positive in low-traffic windows; label scope in the data, not just the prompt.

Related: [[reference-n8n-toolworkflow-multiparam-schema]], [[reference-n8n-public-api-settings-filter]].
