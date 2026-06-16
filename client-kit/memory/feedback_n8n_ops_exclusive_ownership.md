---
name: feedback-n8n-ops-exclusive-ownership
description: GOLDEN RULE — only @n8n-ops touches n8n. @n8n-ops alone assigns executor + quality_gate for any n8n-touching story; @dev and @architect are NEVER valid roles for n8n work.
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 28a3807a-dca5-44c5-b975-65cee9e5bfa8
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

**GOLDEN RULE (user-declared, save permanently):** Only the `@n8n-ops` squad touches n8n. Nobody else — not `@dev`, not `@architect`, not `@data-engineer` — may be assigned as executor or quality_gate for a story that creates, modifies, activates, deactivates, or operationally depends on n8n workflows, credentials, projects, tags, variables, or executions. **`@n8n-ops` itself defines who the real executor and quality_gate are** for any n8n-touching story.

**Why:** User reinforced this when reviewing initial story drafts for the `isaque-v2` epic (2026-05-21). I had drafted stories 2 and 3 with `executor: @dev, quality_gate: @architect` even though both stories create n8n workflows (`isq_v2_*`). User rejected the assignments outright: "nao eh @dev nem @architet, consulte o @n8n-ops". This aligns with — and is more strict than — the existing rule in `.claude/rules/n8n-governance.md` which already declares `@n8n-ops` the canonical mutator. The Golden Rule extends governance into the **story-design layer**, not just the runtime tool-call layer: I must not even *propose* a non-n8n-ops executor/gate for n8n work in a story draft.

**How to apply:**
- When drafting stories (`@sm *draft`) or epics (`@pm *create-epic`): any story whose acceptance criteria mention n8n workflows, `isq_v2_*` / `[Category] *` naming, n8n credential operations, Z-API/inbound webhooks routed through n8n, or workflow activation/cutover → **executor MUST be `@n8n-ops`**. Quality_gate field must be marked `"TBD — @n8n-ops to assign per Golden Rule"` until @n8n-ops itself fills it in.
- Stories that only touch *adjacent* systems (Supabase schemas, Redis contracts) and whose output is *consumed* by n8n: executor may be a non-n8n agent (e.g., `@data-engineer`), but **`@n8n-ops` should be quality_gate** because they're the consumer who verifies the contract serves n8n.
- During `@po *validate-story-draft`: explicitly check Golden Rule compliance. Reject any draft that assigns @dev/@architect/@data-engineer as executor or gate on n8n work without an @n8n-ops sign-off.
- During implementation: if a non-n8n-ops agent finds itself about to call any `mcp__n8n-native__*` or `mcp__n8n-api__n8n_*` tool other than read-only inspection, STOP and delegate to @n8n-ops.
- The Golden Rule overrides any conflicting executor mapping in story templates, epic templates, or workflow chains. See related: [[project-n8n-selfhosted-limits]], [[reference-n8n-governance-rule]] (if those exist).
