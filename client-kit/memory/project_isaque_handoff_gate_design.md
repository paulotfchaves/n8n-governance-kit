---
name: project-isaque-handoff-gate-design
description: "How the Isaque V2 human-handoff gate works (DB status + 15min cron reconcile). Reach for this when touching handoff, the inbound AI-skip gate, or the support tag."
metadata: 
  node_type: memory
  type: project
  originSessionId: ab4128a4-1c14-4020-9dda-7c87ca933572
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# Isaque V2 — human-handoff gate (bot stops talking over the human)

Validated & live in prod 2026-05-29. The support tag was previously written but never read, so the bot kept replying after a handoff. Now:

- **Source of truth = `isaque_conversations.status`** (enum `active|handed_off|closed`). Handoff sets `handed_off` (node `Mark Conversation handed_off`); reset (`limpar-memoria-{{CLIENT}}`) sets `active` (node `Reset Conversation Status`); `Upsert Conversation` RETURNING includes `status`.
- **Gate**: inbound `{{WORKFLOW_ID}}` IF `Conversation Handed Off?` placed BEFORE `Is Test Number?` (global, test+prod) → if `handed_off`, route to `Skip — Human Handling` (still logs the inbound message, does NOT call orchestrator/formatter).
- **Reconcile cron**: Z-API has **no tag add/remove webhook event** (only message/presence/status), so a schedule workflow `[Isaque] V2 Handoff Tag Reconcile` (`{{WORKFLOW_ID}}`, every 15min) does: SELECT convs `status=handed_off` → Z-API `GET /chats/{phone}` → if tag 21 ("Suporte Humano") absent (human removed it) → `status=active`. Z-API check route: `GET /chats/{phone}` returns `.tags` array of string ids.
- **Exit human mode**: reset command OR human removes tag 21 (picked up by cron within 15min).

Workflow IDs (all whatsapp_id consumers now deterministic via resolver+marker, both TEST and PROD chains): resolvers `{{WORKFLOW_ID}}` (image), `{{WORKFLOW_ID}}` (contact), `{{WORKFLOW_ID}}` (location), `{{WORKFLOW_ID}}` (handoff). Prod chain: orchestrator `{{WORKFLOW_ID}}`, formatter `{{WORKFLOW_ID}}`, helper `{{WORKFLOW_ID}}`, handoff `{{WORKFLOW_ID}}`.

Related: [[feedback-resolver-marker-pattern-limits]], [[feedback-deterministic-over-ai-propagation]], [[reference-n8n-public-api-settings-filter]].
