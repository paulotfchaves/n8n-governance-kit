---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---
# N8N Governance — Production Rules

## Scope

This repository (`{{CLIENT}}`) is the **exclusive control plane** for the production n8n instance at `{{N8N_INSTANCE_URL}}` (Easypanel-hosted). Every change to a workflow, credential, project, tag, variable, datatable, or user that lives in that instance MUST flow through the rules in this file.

> **Hosted on Easypanel.** Infra docs: `infra/railway/GOVERNANCE.md` (legacy path, conteúdo marcado como OBSOLETE — pendente refazer para Easypanel)

---

## 1. Canonical Entry Point — `@n8n-ops`

The `@n8n-ops` agent (defined in `squads/n8n-ops/`) is the **only** sanctioned operator for production n8n changes. Other agents (@dev, @architect, @pm, etc.) MUST delegate any n8n MCP mutation to `@n8n-ops`.

| Operation | Agent | Notes |
|-----------|-------|-------|
| Read-only inspection (list/search/get/health) | Any agent | No delegation needed |
| Workflow create / update / activate / deactivate | @n8n-ops | EXCLUSIVE |
| Credential create / delete | @n8n-ops | EXCLUSIVE |
| Project / variable / tag / datatable mutation | @n8n-ops | EXCLUSIVE |
| Workflow execution / webhook trigger | @n8n-ops | EXCLUSIVE |

When uncertain, halt and delegate: `@n8n-ops *help`.

---

## 2. MCP Tool Priority

Two n8n MCP servers are available. **ALWAYS prefer `mcp__n8n-native__` over `mcp__n8n-api__`.**

| Reason | Detail |
|--------|--------|
| Pre-configured auth | `n8n-native` ships with the production JWT already wired |
| SDK-driven correctness | `n8n-native` uses the n8n Workflow SDK (validation, type defs, code-first) |
| Lower error surface | `n8n-api` is REST-style and requires manual schema knowledge |

Fallback to `mcp__n8n-api__*` ONLY when the capability does not exist in `n8n-native` (e.g. `n8n_generate_audit`, `n8n_create_credential`, user/project/variable/tag/execution management).

### Native-first capability map

| Need | Use |
|------|-----|
| Build / update a workflow | `mcp__n8n-native__create_workflow_from_code` / `update_workflow` |
| Find nodes / type defs | `mcp__n8n-native__search_nodes`, `get_node_types`, `get_sdk_reference` |
| Validate before save | `mcp__n8n-native__validate_workflow` (MANDATORY) |
| Test with pinned data | `mcp__n8n-native__prepare_test_pin_data` + `test_workflow` |
| Publish / unpublish | `mcp__n8n-native__publish_workflow` / `unpublish_workflow` |
| Inspect executions | `mcp__n8n-native__search_executions` / `get_execution` |
| Data tables CRUD | `mcp__n8n-native__*data_table*` |

---

## 3. Mandatory Backup Before Mutation

Before ANY `update_workflow`, `archive_workflow`, `unpublish_workflow`, `n8n_update_workflow`, `n8n_delete_workflow`, `n8n_deactivate_workflow`, `n8n_delete_credential`, `n8n_delete_project`, `n8n_delete_variable`, `n8n_delete_tag`, `n8n_delete_datatable_rows`, or `n8n_delete_execution`:

1. Call `mcp__n8n-native__get_workflow_details` (or `mcp__n8n-api__n8n_get_workflow` for non-workflow resources) and capture the full current state.
2. Write the snapshot to `workflows/<workflow-id>__<slug>__<UTC-timestamp>.json` (UTC ISO-8601 with seconds, colons replaced by `-`).
3. Commit the backup to git **before** issuing the mutation.
4. Reference the backup path in the audit log entry (see §6).

Failure to backup is a hard block — abort the mutation and surface the missing snapshot.

> **Location:** `workflows/` (active snapshots) and `workflows/_archive/` (deprecated/superseded snapshots).

---

## 4. Naming Convention — `[Category] Descriptive Name`

Every production workflow name MUST match: `^\[[A-Za-z0-9 ]+\] [A-Z][A-Za-z0-9 \-]+$`

| Good | Bad |
|------|-----|
| `[Beautyglow] Calendar Sync` | `calendar-sync` |
| `[OrionAdvising] Lead Scoring Pipeline` | `Lead Scoring (v2)` |
| `[Internal] Daily DB Snapshot` | `daily snapshot` |

**Category** = customer / vertical / `Internal` / `Shared`. Square brackets are required; one space between bracket and name; first character after the bracket is uppercase.

Rename violations on first observation, before any other change to the workflow.

---

## 5. Required: Error Trigger Workflow Attached

Every **production-activated** workflow MUST have an Error Trigger workflow attached via `settings.errorWorkflow`. If the workflow does not yet have one:

1. Block activation.
2. Create or reuse the `[<Category>] Error Handler` workflow for that category.
3. Wire it via `update_workflow` (set `settings.errorWorkflow = <error-workflow-id>`).
4. Document the linkage in the workflow description.

Error handler workflows themselves are exempt from this rule (they end the chain).

---

## 6. Audit Log — All MCP n8n_* Calls

Every successful or failed `mcp__n8n-native__*` and `mcp__n8n-api__n8n_*` mutation is logged **automatically** by the `audit-n8n-mutation.sh` hook to `docs/n8n-ops-log/<YYYY-MM-DD>-ops-log.md` (a markdown table: timestamp · tool · target · status) — this is the canonical path in the kit (see `CLAUDE.md` → Convenções canônicas). The JSONL shape below documents the conceptual fields:

```json
{"ts":"2026-05-19T14:32:11Z","agent":"n8n-ops","tool":"mcp__n8n-native__update_workflow","args_digest":"sha256:...","workflow_id":"abc123","backup_path":"workflows/abc123__beautyglow-calendar-sync__2026-05-19T14-31-58Z.json","status":"ok","duration_ms":842}
```

Required fields: `ts` (UTC), `agent`, `tool`, `args_digest`, `status` (`ok|error`), `duration_ms`. Optional but expected when relevant: `workflow_id`, `backup_path`, `error`.

Read-only calls (`list`, `search`, `get`, `health_check`) MAY be logged at lower verbosity but mutations MUST always be logged.

---

## 7. Decision Order Cheat Sheet

```
need to touch n8n?
  └─ am I @n8n-ops?
       ├─ no → delegate to @n8n-ops, STOP
       └─ yes →
           ├─ read-only? → use native MCP, log lightly
           └─ mutation?
                ├─ snapshot to workflows/ + commit
                ├─ validate (workflow SDK)
                ├─ apply via mcp__n8n-native__ (fallback to mcp__n8n-api__)
                ├─ confirm error trigger attached (if activating)
                └─ audit logged automatically to docs/n8n-ops-log/<date>-ops-log.md (hook)
```

---

## 8. References

- Operator agent: `.claude/commands/n8n-ops.md` (a Nova; no kit não há `squads/`)
- Slash commands: `/promover`, `/credenciais`, `/integrar-api`, `/infra`, `/n8n-backup`, `/n8n-health`, `/n8n-failures` (`.claude/commands/`)
- Backups: `workflows/backups/` (hook `auto-backup.sh` faz snapshot antes de mutar)
- Audit log: `docs/n8n-ops-log/<date>-ops-log.md` (hook `audit-n8n-mutation.sh`)
- Settings gates enforcing this policy: `.claude/settings.json` (`permissions.ask`/`deny` + hooks)
