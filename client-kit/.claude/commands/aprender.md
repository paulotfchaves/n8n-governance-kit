---
description: Converts n8n failures (tested and fixed) into versioned learnings, so Nova does not repeat the mistake.
argument-hint: "[optional: what to learn; empty = process the failure queue]"
---

# 🧠 /aprender — record a learning (auto-learn)

Closes the loop **tested → failed → fixed → learned**. Each n8n failure becomes a file in
`memory/learned/`, which Nova consults before the next similar operation.

## Steps (Nova follows this)

1. **Fetch open failures.** Read `docs/n8n-ops-log/learning-queue.jsonl` and filter `"status":"open"`.
   (If `$ARGUMENTS` describes a specific learning, use it; otherwise process the queue.)

2. **For each failure**, gather the session context (what you tried, the error, and **how you fixed it**) and
   write `memory/learned/<UTC>-<slug>.md` with:
   ```markdown
   ---
   name: <slug>
   description: "<1 line: symptom + fix>"
   metadata: { type: learned, workflow_id: "<id>", date: "<UTC>" }
   ---
   **Symptom:** what failed (actual error message).
   **Cause:** why it failed.
   **Fix:** what you changed to resolve it (confirmed with real E2E).
   **How to avoid:** the actionable rule to prevent recurrence (what to check BEFORE next time).
   ```
   Language at the level defined in `preferencias.json`. One file per learning.

3. **Index it.** Add a line in `memory/MEMORY.md`, section **Learnings (auto)**:
   `- [<description>](learned/<UTC>-<slug>.md) — <how to avoid, in 1 line>`

4. **Close the queue.** Mark the processed entries as `"status":"resolved"` in `learning-queue.jsonl`
   (rewrite the lines; do not delete the history). Confirm: *"Recorded N learning(s); Nova will consult them before repeating."*

## When to run
- Whenever you fix a flow that failed a test/execution.
- When the Stop hook `learn-gate.sh` warns that there are open failures.
- Before touching a workflow that has already caused errors: **read `memory/learned/` first** (the consecutive-error guard).

## Rules
- A learning is **actionable** (the "How to avoid" is what matters) — not a diary.
- Do not invent: only record what was **confirmed via real E2E**.
- `memory/learned/` is versionable (no secrets) — it is the accumulated wisdom of the user's n8n.
