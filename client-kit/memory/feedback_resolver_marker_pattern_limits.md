---
name: feedback-resolver-marker-pattern-limits
description: "When the resolver-only-tool + agent-marker + deterministic-sender pattern works vs when it loops the agent. Reach for this before applying the [[MARKER]] pattern to a new n8n langchain tool."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: ab4128a4-1c14-4020-9dda-7c87ca933572
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# Resolver+marker pattern: works for fire-and-forget sends, FAILS for tools with conflicting prompt logic

The pattern "make a langchain tool resolver-only (no side-effect, returns a signal) → agent emits a `[[MARKER]]` in its text → a deterministic post-agent node does the real side-effect with payload-sourced `whatsapp_id`" was validated E2E (2026-05-28) for **send_product_image (`[[IMG:url|caption]]`), send_contact_card (`[[CONTACT]]`), send_location (`[[LOC]]`)** — all delivered with http 200 to a deterministic recipient. See [[feedback-deterministic-over-ai-propagation]].

**It first FAILED for the handoff tool, then was FIXED.** Repointing `handoff_human` to a resolver returning `{ready:true}` made **gpt-5-mini loop the tool 8× to Max-iterations(8)**. The fix (validated E2E, exec {{EXECUTION_ID}}) was twofold: (1) resolver returns a **terminal** `{done:true, action_taken:'handoff_queued'}` + "NUNCA chame de novo"; (2) **rewrite** the conflicting prompt line ("Depois de chamar handoff_human, NÃO escreva mais nada — a tool já enviou a mensagem") to the marker model. After both, the agent called the tool once, emitted `[[HANDOFF:reason]]`, and the inbound triggered the full handoff (confirmation http 200 + DB insert) with deterministic whatsapp_id, no double-send. So the pattern DOES generalize to side-effect tools — but only with a terminal resolver result AND a rewritten (not appended) prompt section.

**Two root causes — check both before applying the pattern to a new tool:**
1. **Non-terminal result loops the model.** `ready:true` doesn't look "done" to gpt-5-mini, so it re-calls. Fire-and-forget tools happened to escape this; don't rely on luck. The resolver must return a result that reads as *terminal* (e.g. `{done:true, action_taken:'handoff_queued'}`) AND the prompt rule must explicitly say "do NOT call this tool again; now reply."
2. **Conflicting pre-existing prompt logic.** The handoff tool had deep "Section 4" turn-logic in the system prompt (double-confirmation; "the tool already sent the message — don't reply"). Appending a new "emit `[[HANDOFF]]`" rule at the end CONTRADICTS it → confusion/loop. Tools with no prior prompt logic (image/contact/location) had no conflict.

**How to apply:** only bolt the marker pattern onto a tool whose prompt guidance is minimal/absent. For a tool with existing turn-logic, you must REWRITE that prompt section to the marker model, not append. Always E2E-test in the isolated TEST chain (inbound `Is Test Number?` filter → test copies) and watch for the agent looping the tool. Keep a backup and roll back fast if it loops — a looping tool breaks that path for every request.

Related: [[feedback-deterministic-over-ai-propagation]], [[reference-n8n-native-get-execution-node-data]], [[feedback-gpt5-mini-prompt-hardening]].
