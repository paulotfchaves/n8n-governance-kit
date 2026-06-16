---
name: feedback-human-decisions-via-askuserquestion
description: "GOLDEN RULE — every decision that requires human input MUST be surfaced via the AskUserQuestion tool with options explained for both system impact and day-to-day consequences. Never describe a human gate as \"out of scope\" or \"your call\" without the structured prompt."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 28a3807a-dca5-44c5-b975-65cee9e5bfa8
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

**GOLDEN RULE (user-declared, save permanently):** Every decision that requires human input — including operational gates, stakeholder approvals, scheduling, ambiguous scope choices, security trade-offs, and "out of scope" / "your call" items — MUST be surfaced via the `AskUserQuestion` tool with rich options explaining BOTH (a) how the choice changes the system and (b) what it changes in day-to-day operations. Never close a turn by saying "Nova gate approval is your call" or "wait for human review" in plain prose; always wrap it in `AskUserQuestion`.

**Why:** User reinforced this 2026-05-21 right after the pre-flight review chain (Isaque v2). They had given me a pre-flight surface with ~10 decision points; I'd already done one structured `AskUserQuestion` round for 4 of them. Then I surfaced the remaining "human-gated" items (Nova gate approval, activation execution) as plain text bullets instead of another structured prompt. Their correction: "Toda decisao humana eh via AskUserQuestion." Reason — humans cannot make a good decision from "Nova gate: approve cutover window" alone; they need to see consequence vs alternative, with system change and operational change spelled out. This complements the `askez` skill philosophy (translating technical decisions to natural language) and is more strict: I must not skip the structured prompt even for "obvious" gates.

**How to apply:**
- At end of any chain of work, list remaining decisions. If ANY of them need a human (you), drop them into an `AskUserQuestion` call — never close in prose alone.
- For each option: include both "Técnico" (what node/code/setting changes) AND "Na prática" (what an operator/customer experiences). Trade-off line if applicable.
- Maximum 4 questions per call (tool limit). If more decisions exist, choose the most pressing 4 and queue the rest for the next prompt.
- This rule overrides the temptation to write a polished prose summary. A summary is fine AFTER `AskUserQuestion`, never INSTEAD OF.
- Exception: purely informational close ("the work is done, no decisions pending") can be prose. Anything with a fork-in-the-road = structured prompt.
- Related: [[feedback-n8n-ops-exclusive-ownership]] (Golden Rule #1 — only @n8n-ops touches n8n).
