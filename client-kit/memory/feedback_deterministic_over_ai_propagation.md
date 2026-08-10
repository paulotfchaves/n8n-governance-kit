---
name: feedback-deterministic-over-ai-propagation
description: "User prefers deterministic, payload-sourced context passing over AI/$fromAI-dependent propagation in n8n agent flows. Reach for this when designing how a langchain tool gets/returns context (recipient ids, resolved URLs)."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 5c75c2e1-b4b7-4e58-901c-944ae18ae43f
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# Prefer deterministic context passing over AI-dependent (n8n agent flows)

When the recipient/identifier of a side-effect (e.g. WhatsApp `whatsapp_id`) must be correct, the user wants it sourced **deterministically from the initial payload**, NOT filled by the LLM. The AI can err on exact values (a 12-digit phone), and a wrong recipient is unacceptable.

**Why:** stated explicitly 2026-05-28 after the M1 incident where a hardcoded fallback number leaked real customers' product photos to the user's own number. "ensuring the AI cannot get it wrong."

**How to apply:**
- The security-critical field (recipient) must travel on a path that propagates deterministically. In n8n that is the regular `executeWorkflow` boundary (inbound→orchestrator→formatter), which carries `workflowInputs` reliably — NOT the langchain `toolWorkflow` boundary (see [[reference-n8n-known-pitfalls-isaque-v2]] / n8n KB `n8n-toolworkflow-boundary-bidirectional-block`).
- It is acceptable for NON-critical content (e.g. an image URL the agent just received from a tool) to ride via the agent's text/marker, because the worst case is a wrong/absent photo, never a wrong recipient. The user approved the "agent emits `[[IMG:url]]` marker, formatter sends with payload whatsapp_id" pattern on that basis.
- When proposing a fix, lead with which parts stay deterministic vs which depend on the model, and why the dependent part is safe.

**Empirically confirmed 2026-05-28 (E2E):** the "resolver-only tool + agent `[[IMG:url|caption]]` marker + post-agent deterministic sender" pattern delivered a real product photo. Concretely: `send_product_image` was made **resolver-only** (returns `{found,image_url,caption}`, no direct send, no `sent/error/note_for_agent`); the agent then reliably emitted the marker; the Formatter parsed it and sent via the Helper with `phone = whatsapp_id` from the inbound payload → Z-API http 200. Key proof: a base `executeWorkflow` harness passing a fixed `whatsapp_id` got http 200, while the langchain `toolWorkflow` boundary nulls the same field (causing the prior 400). **Anti-pattern that blocked it:** the tool doing its own send AND returning a `note_for_agent:"do NOT claim image was sent"` — that suppressed the marker even though the system prompt said to emit it. Make resolver tools return ONLY resolution data; never have a tool emit contradictory instructions to the agent.

**Related process feedback (same session):** test risky n8n changes in an **isolated copy** routed by a filter on specific test numbers — never iterate the redesign directly on the live customer path. The user explicitly asked for this after a blind change caused an outage. See [[feedback-n8n-real-e2e-validation-only]].
