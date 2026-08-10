---
description: Applies a change safely — isolated flow (duplicate→test→backup→promote) or direct (only for trivial changes).
argument-hint: "[workflow id or name] [what to change]"
---

# 🚦 /promover — change production without breaking it

Every change to an active workflow goes through here. Nova **always asks** which flow to use:

- **Isolated** (default, recommended): tests on a copy, only promotes with 100% pass. Production stays intact until the end.
- **Direct**: applies straight to production. Only for trivial and reversible changes (e.g. adjusting a text), with confirmation.

## Isolated flow (Nova follows this)

1. **Backup** the current production workflow → `workflows/backups/<id>__pre-promotion__<UTC>.json` (the `auto-backup.sh` hook already does this on update; do it explicitly here too).
2. **Duplicate**: create a copy of the workflow (`[Test] <name>`), **inactive**, tag `status:test`.
3. **Isolate**: route the copy through a test identifier (test number/route) — production **receives nothing** from the copy.
4. **Test until 100%**: apply the change to the copy; validate with **pinned data** (`prepare_test_pin_data` + `test_workflow`) and then with a **real payload** (validation only counts as real E2E). Iterate until green.
5. **Promote**: only at 100% → apply the change to the production workflow (`mcp__n8n-native__update_workflow`, gate `ask`), ensure `settings.errorWorkflow` is attached, tag `status:prod`.
6. **Clean up + log**: archive/remove the test copy; record in the audit log what changed and the backup path.

## Direct flow (trivial only)
- Backup → direct change in production (gate `ask`) → confirm the effect. No copy step.

## Rules
- Ask **isolated or direct** before touching production. Default = isolated.
- Never test blindly on the live path. `delete` does not happen here (the harness blocks it — only through the n8n UI).
