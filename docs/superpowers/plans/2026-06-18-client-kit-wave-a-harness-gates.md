# Client-kit Wave A — Harden Harness + Gates + Security (Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the 5 governance/security gaps in the client-kit: complete the `deny` list for all destructive operations, add a read-only allowlist, create the pre-mutation auto-backup hook, create the `.gitignore` (closes the `N8N_TOKEN` leak), and create `AGENTS.md` (Codex gate).

**Architecture:** The client-kit is the DISTRIBUTED artifact (goes in the zip, AIOX-free). Changes are to the kit's config/hooks/markdown. Tests live in `control-plane/tests/` (NOT included in the zip — `KIT_ITEMS` does not include them) and validate the config by reading `../../client-kit/...`. Hooks follow the `audit-n8n-mutation.sh` philosophy: **best-effort, never blocking** (`exit 0`).

**Tech Stack:** JSON (settings), Bash (hooks), Markdown (AGENTS.md), Node 20 (tests via `node`, inline harness styled after `test-gate.mjs`).

## Global Constraints

- **Client-kit = distributed artifact.** Changes to it go into the buyer's zip. No AIOX in the kit. Tests NEVER in the kit — they live in `control-plane/tests/`.
- **Gates are physical:** `.claude/settings.json` (`allow` read-only, `ask` mutation, `deny` destructive) + hooks. The `settings.json` policy must match the risk table in `.claude/commands/n8n-ops.md` (delete = ⛔ deny).
- **Hooks never hard-block:** `set -u`, no `set -e`, `exit 0` always (same philosophy as `audit-n8n-mutation.sh`). I/O or network failures must not abort the non-technical user's operation.
- **Backup path:** `workflows/backups/<id>__<label>__<UTC>.json` (UTC ISO-8601, `:` → `-`).
- **Secrets:** `N8N_URL`/`N8N_TOKEN` read from env or `.claude/settings.local.json` (same as `n8n-check.sh`). `settings.local.json` contains the token → **MUST** be gitignored.
- **`archive`/`unpublish`/`deactivate` stay in `ask`** (reversible); only the `n8n_delete_*` (irreversible) go to `deny`. Product decision: the user confirms reversible operations; deletes are only via the n8n UI.
- **No overlap** between `allow`/`ask`/`deny` (a tool in one list only).
- **Node 20, POSIX-ish bash.**

---

## File Structure

```
client-kit/
├── .claude/settings.json         # MODIFY: complete deny + allow read-only + wire auto-backup
├── .claude/hooks/auto-backup.sh  # CREATE: pre-mutation snapshot (best-effort)
├── .gitignore                    # CREATE: settings.local.json, .equipe/, credenciais/, artifacts
├── AGENTS.md                     # CREATE: Codex gate (governance parity with CLAUDE.md)
└── install.sh                    # MODIFY: ITEMS += .gitignore, AGENTS.md
control-plane/
├── onboarding/kit-builder.mjs    # MODIFY: KIT_ITEMS += .gitignore, AGENTS.md
└── tests/
    ├── test-kit-gates.mjs        # CREATE
    ├── test-auto-backup.mjs      # CREATE
    ├── test-kit-distribution.mjs # CREATE
    └── test-agents-md.mjs        # CREATE
```

---

## Task 1: Complete `settings.json` gates (full deny + read-only allow)

**Files:**
- Modify: `client-kit/.claude/settings.json`
- Test: `control-plane/tests/test-kit-gates.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: canonical kit permission policy — `deny` covers all `n8n_delete_*`; `allow` covers read-only; `ask` covers reversible mutations.

- [ ] **Step 1: Write the failing test `control-plane/tests/test-kit-gates.mjs`**

```javascript
// test-kit-gates.mjs — validates the client-kit permission policy (physical gates).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETTINGS = join(HERE, '..', '..', 'client-kit', '.claude', 'settings.json');
const cfg = JSON.parse(readFileSync(SETTINGS, 'utf8'));
const { allow = [], ask = [], deny = [] } = cfg.permissions || {};

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

const DESTRUCTIVE = ['n8n_delete_workflow', 'n8n_delete_credential', 'n8n_delete_user', 'n8n_delete_project', 'n8n_delete_tag', 'n8n_delete_variable', 'n8n_delete_datatable_rows', 'n8n_delete_execution'];
for (const d of DESTRUCTIVE) t(`deny covers ${d}`, deny.includes(`mcp__n8n-api__${d}`));

const READONLY = ['mcp__n8n-native__get_workflow_details', 'mcp__n8n-native__search_workflows', 'mcp__n8n-api__n8n_list_workflows', 'mcp__n8n-api__n8n_get_credential_schema', 'mcp__n8n-api__n8n_health_check'];
for (const r of READONLY) t(`allow covers read-only ${r}`, allow.includes(r));

const MUTATIONS = ['mcp__n8n-native__update_workflow', 'mcp__n8n-api__n8n_activate_workflow', 'mcp__n8n-api__n8n_create_credential'];
for (const m of MUTATIONS) t(`ask covers mutation ${m}`, ask.includes(m));

// no overlap between lists
const inter = (a, b) => a.filter((x) => b.includes(x));
t('no overlap allow∩ask', inter(allow, ask).length === 0);
t('no overlap allow∩deny', inter(allow, deny).length === 0);
t('no overlap ask∩deny', inter(ask, deny).length === 0);

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (kit-gates)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Run and see it fail**

Run: `node control-plane/tests/test-kit-gates.mjs`
Expected: FAIL on `deny covers n8n_delete_user/...` and on `allow covers read-only ...` (current config only denies 2 deletes and has no `allow`).

- [ ] **Step 3: Replace `client-kit/.claude/settings.json` with the hardened version**

```json
{
  "$comment": "n8n-ops-kit — physical governance gate. DESTRUCTIVE (deletes) in deny (irreversible, only via n8n UI). Reversible MUTATIONS in ask. READ-ONLY in allow (no friction). Hooks: auto-backup BEFORE mutating + audit (pre and post). Token/URL in settings.local.json (env), not here.",
  "permissions": {
    "allow": [
      "mcp__n8n-native__search_workflows",
      "mcp__n8n-native__search_nodes",
      "mcp__n8n-native__search_executions",
      "mcp__n8n-native__search_data_tables",
      "mcp__n8n-native__search_folders",
      "mcp__n8n-native__search_projects",
      "mcp__n8n-native__get_workflow_details",
      "mcp__n8n-native__get_execution",
      "mcp__n8n-native__get_node_types",
      "mcp__n8n-native__get_suggested_nodes",
      "mcp__n8n-native__get_sdk_reference",
      "mcp__n8n-api__n8n_list_workflows",
      "mcp__n8n-api__n8n_list_credentials",
      "mcp__n8n-api__n8n_list_executions",
      "mcp__n8n-api__n8n_list_projects",
      "mcp__n8n-api__n8n_list_tags",
      "mcp__n8n-api__n8n_list_users",
      "mcp__n8n-api__n8n_list_variables",
      "mcp__n8n-api__n8n_list_datatables",
      "mcp__n8n-api__n8n_get_workflow",
      "mcp__n8n-api__n8n_get_workflow_tags",
      "mcp__n8n-api__n8n_get_execution",
      "mcp__n8n-api__n8n_get_credential_schema",
      "mcp__n8n-api__n8n_get_tag",
      "mcp__n8n-api__n8n_get_user",
      "mcp__n8n-api__n8n_get_datatable",
      "mcp__n8n-api__n8n_get_datatable_rows",
      "mcp__n8n-api__n8n_health_check",
      "mcp__n8n-api__n8n_generate_audit"
    ],
    "ask": [
      "mcp__n8n-native__update_workflow",
      "mcp__n8n-native__publish_workflow",
      "mcp__n8n-native__unpublish_workflow",
      "mcp__n8n-native__execute_workflow",
      "mcp__n8n-native__archive_workflow",
      "mcp__n8n-api__n8n_create_workflow",
      "mcp__n8n-api__n8n_update_workflow",
      "mcp__n8n-api__n8n_activate_workflow",
      "mcp__n8n-api__n8n_deactivate_workflow",
      "mcp__n8n-api__n8n_execute_workflow",
      "mcp__n8n-api__n8n_trigger_webhook",
      "mcp__n8n-api__n8n_create_credential",
      "Bash(git push:*)",
      "Bash(gh pr create:*)",
      "Bash(gh pr merge:*)"
    ],
    "deny": [
      "mcp__n8n-api__n8n_delete_workflow",
      "mcp__n8n-api__n8n_delete_credential",
      "mcp__n8n-api__n8n_delete_user",
      "mcp__n8n-api__n8n_delete_project",
      "mcp__n8n-api__n8n_delete_tag",
      "mcp__n8n-api__n8n_delete_variable",
      "mcp__n8n-api__n8n_delete_datatable_rows",
      "mcp__n8n-api__n8n_delete_execution"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "mcp__n8n-native__(update_workflow|archive_workflow|publish_workflow|unpublish_workflow)|mcp__n8n-api__n8n_(update_workflow|activate_workflow|deactivate_workflow)",
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/auto-backup.sh" }
        ]
      },
      {
        "matcher": "mcp__n8n-native__update_workflow|mcp__n8n-native__publish_workflow|mcp__n8n-native__unpublish_workflow|mcp__n8n-native__execute_workflow|mcp__n8n-native__archive_workflow|mcp__n8n-api__n8n_create_workflow|mcp__n8n-api__n8n_update_workflow|mcp__n8n-api__n8n_activate_workflow|mcp__n8n-api__n8n_deactivate_workflow|mcp__n8n-api__n8n_execute_workflow|mcp__n8n-api__n8n_trigger_webhook|mcp__n8n-api__n8n_create_credential",
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/audit-n8n-mutation.sh pre" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "mcp__n8n-native__update_workflow|mcp__n8n-native__publish_workflow|mcp__n8n-native__unpublish_workflow|mcp__n8n-native__execute_workflow|mcp__n8n-native__archive_workflow|mcp__n8n-api__n8n_create_workflow|mcp__n8n-api__n8n_update_workflow|mcp__n8n-api__n8n_activate_workflow|mcp__n8n-api__n8n_deactivate_workflow|mcp__n8n-api__n8n_execute_workflow|mcp__n8n-api__n8n_trigger_webhook|mcp__n8n-api__n8n_create_credential",
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/audit-n8n-mutation.sh post" }
        ]
      }
    ]
  }
}
```

- [ ] **Step 4: Run and see it pass**

Run: `node control-plane/tests/test-kit-gates.mjs`
Expected: all `✅ PASS`; `🎉 ALL PASSED (kit-gates)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add client-kit/.claude/settings.json control-plane/tests/test-kit-gates.mjs
git commit -m "feat(client-kit): complete destructive deny + read-only allow + wire auto-backup"
```

---

## Task 2: Pre-mutation auto-backup hook

**Files:**
- Create: `client-kit/.claude/hooks/auto-backup.sh`
- Test: `control-plane/tests/test-auto-backup.mjs`

**Interfaces:**
- Consumes: PreToolUse payload on stdin (JSON with the workflow id in `id`/`workflowId`); `N8N_URL`/`N8N_TOKEN` from env or `settings.local.json`.
- Produces: snapshot at `$CLAUDE_PROJECT_DIR/workflows/backups/<id>__pre-mutation__<UTC>.json`. On `BACKUP_DRY_RUN=1` prints the path and exits without curl. No id in payload → silent `exit 0`. NEVER blocks.

- [ ] **Step 1: Write the failing test `control-plane/tests/test-auto-backup.mjs`**

```javascript
// test-auto-backup.mjs — validates id extraction + hook path (dry-run mode, no network).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'auto-backup.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };
const run = (payload) => execFileSync('bash', [HOOK], {
  input: payload, encoding: 'utf8',
  env: { ...process.env, BACKUP_DRY_RUN: '1', CLAUDE_PROJECT_DIR: '/tmp/kit-test' },
}).trim();

const withId = run('{"tool_name":"mcp__n8n-api__n8n_update_workflow","tool_input":{"id":"abc123","name":"x"}}');
t('dry-run prints path with id', withId.startsWith('/tmp/kit-test/workflows/backups/abc123__pre-mutation__'));
t('path ends in .json', withId.endsWith('.json'));

const withWorkflowId = run('{"tool_input":{"workflowId":"wf_9"}}');
t('accepts workflowId', withWorkflowId.includes('/workflows/backups/wf_9__pre-mutation__'));

const noId = run('{"tool_name":"mcp__n8n-api__n8n_create_workflow","tool_input":{"name":"new"}}');
t('no id (create) → empty output', noId === '');

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (auto-backup)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Run and see it fail**

Run: `node control-plane/tests/test-auto-backup.mjs`
Expected: FAIL — `bash: .../auto-backup.sh: No such file or directory` (execFileSync throws).

- [ ] **Step 3: Create `client-kit/.claude/hooks/auto-backup.sh`**

```bash
#!/usr/bin/env bash
# auto-backup.sh — PreToolUse: snapshot the workflow BEFORE mutating, in workflows/backups/.
# Best-effort: NEVER blocks (same philosophy as audit). Reads N8N_URL/N8N_TOKEN from env or settings.local.json.
# BACKUP_DRY_RUN=1 → prints the path it would save and exits (for testing), without curl.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
LOCAL="$ROOT/.claude/settings.local.json"
OUT_DIR="$ROOT/workflows/backups"

read_json() { # $1 = key
  [ -f "$LOCAL" ] || return 0
  grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" | head -1 | sed -E 's/.*"([^"]*)"$/\1/'
}

PAYLOAD="$(cat 2>/dev/null || true)"
WID="$(printf '%s' "$PAYLOAD" | grep -oE '"(workflowId|id)"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$WID" ] && exit 0   # no id (e.g. create) → nothing to back up

TS="$(date -u +%Y-%m-%dT%H-%M-%SZ 2>/dev/null || echo unknown)"
OUT="$OUT_DIR/${WID}__pre-mutation__${TS}.json"

if [ "${BACKUP_DRY_RUN:-0}" = "1" ]; then echo "$OUT"; exit 0; fi

URL="${N8N_URL:-$(read_json N8N_URL)}"
TOKEN="${N8N_TOKEN:-$(read_json N8N_TOKEN)}"
case "$URL" in ""|*SUA-INSTANCIA*) exit 0 ;; esac
case "$TOKEN" in ""|*COLE_AQUI*) exit 0 ;; esac
URL="${URL%/}"

mkdir -p "$OUT_DIR" 2>/dev/null || true
curl -s --max-time 20 -H "X-N8N-API-KEY: $TOKEN" "$URL/api/v1/workflows/$WID" -o "$OUT" 2>/dev/null || true
[ -s "$OUT" ] || rm -f "$OUT" 2>/dev/null || true   # remove empty/error backup
exit 0
```

- [ ] **Step 4: Make executable and run the test**

Run:
```bash
chmod +x client-kit/.claude/hooks/auto-backup.sh && node control-plane/tests/test-auto-backup.mjs
```
Expected: all `✅ PASS`; `🎉 ALL PASSED (auto-backup)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add client-kit/.claude/hooks/auto-backup.sh control-plane/tests/test-auto-backup.mjs
git commit -m "feat(client-kit): pre-mutation auto-backup hook (best-effort, never blocks)"
```

---

## Task 3: Kit `.gitignore` + propagate `.gitignore`/`AGENTS.md` to distribution

**Files:**
- Create: `client-kit/.gitignore`
- Modify: `client-kit/install.sh` (`ITEMS=(...)` line)
- Modify: `control-plane/onboarding/kit-builder.mjs` (`KIT_ITEMS = [...]` line)
- Test: `control-plane/tests/test-kit-distribution.mjs`

**Interfaces:**
- Consumes: `buildKitZip(clientKitDir, buildRoot, jobId, tokens)` (from `kit-builder.mjs`).
- Produces: distributed zip contains `.gitignore` and `AGENTS.md`; `settings.local.json` (with the token) is protected by `.gitignore` at the destination.

- [ ] **Step 1: Write the failing test `control-plane/tests/test-kit-distribution.mjs`**

```javascript
// test-kit-distribution.mjs — ensures .gitignore and AGENTS.md are included in the distributed zip.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildKitZip } from '../onboarding/kit-builder.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT_KIT = join(HERE, '..', '..', 'client-kit');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

const tmp = mkdtempSync(join(tmpdir(), 'kit-dist-'));
try {
  const { zipPath } = buildKitZip(CLIENT_KIT, tmp, 'disttest', {});
  const listing = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  t('.gitignore in zip', /(^|\n)\.gitignore(\n|$)/.test(listing));
  t('AGENTS.md in zip', /(^|\n)AGENTS\.md(\n|$)/.test(listing));
  t('CLAUDE.md still in zip (sanity)', /(^|\n)CLAUDE\.md(\n|$)/.test(listing));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (kit-distribution)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Run and see it fail**

Run: `node control-plane/tests/test-kit-distribution.mjs`
Expected: FAIL on `.gitignore in zip` and `AGENTS.md in zip` (they do not exist yet and are not in `KIT_ITEMS`). `CLAUDE.md` passes.

- [ ] **Step 3: Create `client-kit/.gitignore`**

```gitignore
# n8n-ops-kit — NEVER version secrets or local state.
# settings.local.json holds the N8N_TOKEN (and N8N_MCP_TOKEN) — would leak if committed.
.claude/settings.local.json

# Buyer identity + credentials intake (filled in by the user)
.equipe/
credenciais/

# Installer artifacts
.n8n-ops-kit-backup-*/
.n8n-ops-kit-stage-*/
.n8n-ops-kit-install.log
```

- [ ] **Step 4: Add `.gitignore` and `AGENTS.md` to `ITEMS` in `install.sh`**

In `client-kit/install.sh`, replace:
```bash
ITEMS=(".claude" ".mcp.json" "CLAUDE.md" "knowledge" "memory" "rules")
```
with:
```bash
ITEMS=(".claude" ".mcp.json" "CLAUDE.md" "AGENTS.md" ".gitignore" "knowledge" "memory" "rules")
```

- [ ] **Step 5: Add `.gitignore` and `AGENTS.md` to `KIT_ITEMS` in `kit-builder.mjs`**

In `control-plane/onboarding/kit-builder.mjs`, replace:
```javascript
const KIT_ITEMS = ['.claude', '.mcp.json', 'CLAUDE.md', 'knowledge', 'memory', 'rules'];
```
with:
```javascript
const KIT_ITEMS = ['.claude', '.mcp.json', 'CLAUDE.md', 'AGENTS.md', '.gitignore', 'knowledge', 'memory', 'rules'];
```

> NOTE: the test only passes after Task 4 creates `client-kit/AGENTS.md` (the `cpSync`/zip only includes existing items). If run in isolation before Task 4, `AGENTS.md in zip` still fails — expected; re-validate at the end of Task 4.

- [ ] **Step 6: Commit**

```bash
git add client-kit/.gitignore client-kit/install.sh control-plane/onboarding/kit-builder.mjs control-plane/tests/test-kit-distribution.mjs
git commit -m "feat(client-kit): .gitignore (protects N8N_TOKEN) + distribute .gitignore/AGENTS.md in zip"
```

---

## Task 4: `AGENTS.md` — Codex governance gate

**Files:**
- Create: `client-kit/AGENTS.md`
- Test: `control-plane/tests/test-agents-md.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `client-kit/AGENTS.md` with the non-negotiable n8n operating rules for Codex (parity with `CLAUDE.md`).

- [ ] **Step 1: Write the failing test `control-plane/tests/test-agents-md.mjs`**

```javascript
// test-agents-md.mjs — ensures AGENTS.md exists and covers the governance anchors.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENTS = join(HERE, '..', '..', 'client-kit', 'AGENTS.md');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

let txt = '';
try { txt = readFileSync(AGENTS, 'utf8'); } catch { /* fails below */ }
t('AGENTS.md exists and is non-empty', txt.length > 200);
for (const anchor of ['/n8n-ops', 'approval', 'backup', 'settings.local.json', 'native', 'Railway']) {
  t(`covers anchor "${anchor}"`, txt.toLowerCase().includes(anchor.toLowerCase()));
}

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (agents-md)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Run and see it fail**

Run: `node control-plane/tests/test-agents-md.mjs`
Expected: FAIL — `AGENTS.md exists and is non-empty` (file does not exist).

- [ ] **Step 3: Create `client-kit/AGENTS.md`**

```markdown
# AGENTS.md — governed n8n operation (Codex)

This project operates an n8n instance with **maximum governance**. You (Codex) are the operator.
The same law as `CLAUDE.md` applies: **no automation is executed, activated, or modified without
explicit user approval.** Every mutation has a backup before and a log after.

## How to operate

Act as **Nova**, the n8n instance guardian (the full persona is in `.claude/commands/n8n-ops.md`).
For inspection (list/get/search/health) act directly; for any mutation, ask for confirmation — and the harness
requires it too (`.claude/settings.json`).

## Risk classification (gate by level)

| Level | Operations | Gate |
|-------|-----------|------|
| 🟢 Low (auto) | list, get, search, health, inspect | Execute directly (`allow`) |
| 🟡 Medium (log) | create workflow (inactive), test credential | Execute + audit |
| 🔴 High (approval) | execute, activate, deactivate, update, publish, archive | Harness prompts for confirmation (`ask`) |
| ⛔ Blocked (deny) | **delete** workflow/credential/user/project/tag/variable/datatable/execution | Harness BLOCKS — deletes are only via the n8n UI |

These gates are **physical** (`.claude/settings.json`): `ask` forces a prompt before mutation; `deny` blocks
deletes. The `auto-backup.sh` hook takes a snapshot before mutating; `audit-n8n-mutation.sh` logs everything.

## Non-negotiables

1. **Backup before modifying** any workflow/credential (`workflows/backups/<id>__<slug>__<UTC>.json`).
2. **MCP native-first:** prefer `mcp__n8n-native__*`; fall back to `mcp__n8n-api__*` only when capability is missing.
3. **Validation only counts as real E2E** — `validate`/pin give false positives; confirm with a production payload.
4. **Risk integrations tested in isolation** (routed copy by test identifier) before touching production.
5. **Naming `[Category] Name`** + **Error Trigger** (`settings.errorWorkflow`) required to activate.
6. **Credentials:** `N8N_URL` and `N8N_TOKEN` are for YOUR n8n instance (NOT the Railway token), they live in
   `.claude/settings.local.json` (gitignored, never commit). Before operating: `bash .claude/hooks/n8n-check.sh`.
7. **Sensitive operation** (git push, deploy, creating a service on **Railway**) → stop and confirm with the user.

## Embedded knowledge

Consult before building: `knowledge/` (APIs, patterns, n8n platform, pitfalls), `memory/` (production
battle scars — read `MEMORY.md`), `rules/n8n-governance.md`. Use the n8n skills in `.claude/skills/`.
```

- [ ] **Step 4: Run and see it pass (this test + the distribution test from Task 3)**

Run:
```bash
node control-plane/tests/test-agents-md.mjs && node control-plane/tests/test-kit-distribution.mjs
```
Expected: both `🎉 ALL PASSED` (now `AGENTS.md in zip` passes because the file exists and is in `KIT_ITEMS`).

- [ ] **Step 5: Run the FULL Wave A suite**

Run:
```bash
node control-plane/tests/test-kit-gates.mjs && node control-plane/tests/test-auto-backup.mjs && node control-plane/tests/test-kit-distribution.mjs && node control-plane/tests/test-agents-md.mjs
```
Expected: 4 suites `🎉 ALL PASSED`.

- [ ] **Step 6: Commit**

```bash
git add client-kit/AGENTS.md control-plane/tests/test-agents-md.mjs
git commit -m "feat(client-kit): AGENTS.md — n8n governance gate for Codex"
```

---

## Self-Review (filled)

**1. Coverage (gaps 1-5):**

| Gap | Task |
|---|---|
| 1. Incomplete deny (delete_user/project/tag/variable/datatable/execution) | Task 1 |
| 2. No read-only allowlist | Task 1 |
| 3. No auto-backup hook | Task 2 (+ wired in settings in Task 1) |
| 4. `settings.local.json` not gitignored (token leak) | Task 3 |
| 5. No `AGENTS.md` (Codex) | Tasks 3 (distribution) + 4 (content) |

**2. Placeholder scan:** no TBD/TODO. Every step has complete content. The NOTE in Task 3/Step 5 is an explicit ordering dependency (AGENTS.md comes in Task 4), revalidated in Step 4 of Task 4 — not a placeholder.

**3. Consistency:** the auto-backup hook matcher (Task 1, inside settings.json) references `.claude/hooks/auto-backup.sh` created in Task 2 — wired in Task 1, script in Task 2 (the config is inert until the file exists; no breakage, since a missing hook is a no-op). `KIT_ITEMS`/`ITEMS` in Task 3 include `AGENTS.md` created in Task 4 — dependency flagged. Tool names and paths consistent with the real `settings.json`/`n8n-check.sh`/`kit-builder.mjs`.

**Ordering note for the executor:** Tasks 1→4 are sequential. The distribution test (Task 3) is only 100% green after Task 4 (AGENTS.md must exist). Step 5 of Task 4 re-validates the full suite.
```
