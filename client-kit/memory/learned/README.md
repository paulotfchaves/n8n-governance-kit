# memory/learned/ — auto-recorded lessons

Each file here is a **scar** from this user's n8n work: a failure that occurred, was fixed, and became a rule to prevent repetition. The agent records via **`/aprender`** and **consults this folder before building or fixing** — this is the anti-consecutive-error system.

## Format (one file per lesson)

```markdown
---
name: <slug>
description: "<symptom + fix, 1 line>"
metadata: { type: learned, workflow_id: "<id>", date: "<UTC>" }
---
**Symptom:** the actual error.
**Cause:** why it happened.
**Fix:** what resolved it (confirmed by real E2E).
**How to avoid:** the actionable rule (what to check BEFORE next time).
```

## How the loop works

1. `capture-failure.sh` (hook) records **every** execution/test with an error in `docs/n8n-ops-log/learning-queue.jsonl`.
2. `/aprender` distills open failures into files here + indexes them in `MEMORY.md`.
3. `learn-gate.sh` (Stop hook) reminds you to run `/aprender` if there are open failures remaining.
4. The agent reads this folder before touching a flow → does not repeat the error.

> Versioned on purpose (not a secret) — it is the production memory of your operation.
