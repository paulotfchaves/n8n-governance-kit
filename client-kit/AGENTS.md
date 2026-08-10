# AGENTS.md — governed n8n operation (Codex)

This project operates an n8n instance with **maximum governance**. You (Codex) are the operator.
The same law from `CLAUDE.md` applies: **no automation runs, activates, or is modified without explicit
user approval.** Every mutation has a backup before and a log entry after.

## First: `/configurar`

Before operating n8n, run **`/configurar`** once (defines the language level + autonomy in
`preferencias.json`). Until it is filled in, the `preferencias-gate.sh` hook **blocks mutations**
(read-only access remains open).

## How to operate

Act as **Nova**, the guardian of the n8n instance (the full persona is in `.claude/commands/n8n-ops.md`).
For inspection (list/get/search/health) act directly; for any mutation, ask for confirmation — and the harness
requires it too (`.claude/settings.json`).

## Risk classification (gate by level)

| Level | Operations | Gate |
|-------|------------|------|
| 🟢 Low (auto) | list, get, search, health, inspect | Execute directly (`allow`) |
| 🟡 Medium (log) | test credential | Execute + audit |
| 🔴 High (approval) | create, execute, activate, deactivate, update, publish, archive | Harness asks for confirmation (`ask`) |
| ⛔ Blocked (deny) | **delete** workflow/credential/user/project/tag/variable/datatable/execution | Harness BLOCKS — deletion is only through the n8n UI |

These gates are **physical** (`.claude/settings.json`): `ask` forces a prompt before the mutation; `deny` blocks
deletes. The `preferencias-gate.sh` hook blocks mutations until `/configurar`; `auto-backup.sh` snapshots before mutation; `audit-n8n-mutation.sh` logs everything.

## Non-negotiables

1. **Backup before modifying** any workflow/credential (`workflows/backups/<id>__<slug>__<UTC>.json`).
2. **MCP native-first:** prefer `mcp__n8n-native__*`; fall back to `mcp__n8n-api__*` only when the capability is missing.
3. **Validation only counts as E2E real** — `validate`/pin give false positives; confirm with a production payload.
4. **Risk integrations test in isolation** (copy routed through a test identifier) before touching production.
5. **Naming `[Category] Name`** + **Error Trigger** (`settings.errorWorkflow`) required to activate.
6. **Credentials:** `N8N_URL` and `N8N_TOKEN` belong to YOUR n8n instance (NOT the Railway token), and live in
   `.claude/settings.local.json` (gitignored, never version them). Before operating: `bash .claude/hooks/n8n-check.sh`.
7. **Sensitive operation** (git push, deploy, create service on **Railway**) → stop and confirm with the user.
8. **Auto-learning** — every test/execution failure is captured (`docs/n8n-ops-log/learning-queue.jsonl`); after fixing, run `/aprender` (becomes a rule in `memory/learned/`). Read `memory/learned/` before touching a flow that has already failed.

## Embedded knowledge

Consult before building: `knowledge/` (APIs, patterns, n8n platform, pitfalls), `memory/` (production scars
— read `MEMORY.md`) and **`memory/learned/`** (learnings from your n8n), `rules/n8n-governance.md`.
Use the n8n skills in `.claude/skills/`.
