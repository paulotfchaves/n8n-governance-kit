---
name: reference-v2-replay-workflow
description: "How to run V1→V2 scenario replay tests for the Isaque pipeline ({{CLIENT}}) — extract V1 messages from {{CLIENT_CHAT_TABLE}}, build fixtures, replay with phone substitution, poll for outbound, fix-loop."
metadata: 
  node_type: memory
  type: reference
  originSessionId: 386d0edb-7e4e-4f62-be95-537419d5fb1b
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, recipient name, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# V1→V2 replay test workflow (Isaque, {{CLIENT}})

## When to use this

Whenever V2 pipeline (Isaque) changes (prompt, tools, guardrails, schema) and you need to confirm V1 customer message patterns still get coherent responses **before** cutting over Z-API webhook from v1 → v2.

## Source of V1 scenarios

`{{CLIENT_CHAT_TABLE}}` table in postgres-ia DB (credential `{{CREDENTIAL_ID}}`). LangChain chat memory format: `id, session_id (phone), message (JSON {type:human|ai, content})`. ~33 distinct sessions in any 500-message window.

## Test infrastructure

1. **Exploration sampler workflow** — manual trigger + Postgres SELECT, returns last N rows as items. Disposable.
2. **Test Helper webhook** — `[EXPLORATION] V2 Test Helper` (`{{WORKFLOW_ID}}` if still alive). Three actions via `{"action": "..."}`:
   - `reset` — DELETE {{TENANT_RECIPIENT}} conversation (cascade → messages, tool_calls, handoffs)
   - `last` — SELECT direction/body/dry_run/sent_at last 30 messages
   - `fix_cartao` — UPDATE cartão de crédito guardrail block→substitute (apply if not already)
3. **Shell scripts** — `tests/v2-replay/{run-one.sh, run-batch.sh}`. Send Z-API-shaped payload to `/webhook/isaque-v2-inbound` with `phone={{TENANT_PHONE}}` ({{TENANT_RECIPIENT}}, single recipient for all replays). Poll DB until outbound row appears or 240s timeout.

## Required isolation (Golden Rule learned from this session)

All scenarios use {{TENANT_RECIPIENT}}'s phone for Z-API send safety, but each test MUST reset conversation in DB before next send — otherwise the orchestrator reads accumulated history and merges contexts (one big stress test, not 100 isolated cenários). `isaque_conversations` ON DELETE CASCADE handles the cleanup.

## Latency expectations (post-FIX12, 2026-05-22)

- Mean 23s end-to-end (inbound → DB outbound row)
- P95 around 50s
- Worst observed: 53s for complex product inquiries with tool calls
- Timeout threshold of 240s is generous — anything above 60s indicates degradation worth investigating

## Failure modes the harness catches

- `timed_out:true` — orchestrator/formatter loop or guardrail block (no outbound)
- `outbound:null` but `last_count > 0` — only inbound logged; check formatter execution for `skipped:true, reason:guardrail_block:*`
- `outbound.body` empty string — formatter ran but produced nothing usable
- `send_http != 200` — V2 Inbound webhook rejected payload (rare, schema issue)

## Coverage benchmark

94 unique V1 scenarios across 9 intent categories cleared 100% post-FIX12. If a future test run drops below ~95% pass rate on this same fixture set, investigate before any further changes.

Related: [[reference-n8n-known-pitfalls-isaque-v2]] (item #10 — guardrail block truncates entire message), [[feedback-n8n-real-e2e-validation-only]] (only real E2E counts).
