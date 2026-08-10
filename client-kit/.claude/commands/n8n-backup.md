---
allowed-tools: Bash, Read
description: Snapshot of all (non-archived) workflows into workflows/backups/{date}/. Read-only.
---

# /n8n-backup — full workflow backup

Saves each production workflow to `workflows/backups/{YYYY-MM-DD}/{id}-{slug}.json`. Read-only against the n8n REST API. Honours `rules/n8n-governance.md` (backup) — idempotent (re-running on the same day overwrites, does not duplicate).

## Steps

1. Load credentials (env or `.claude/settings.local.json`):
   ```bash
   ROOT="${CLAUDE_PROJECT_DIR:-.}"; LOCAL="$ROOT/.claude/settings.local.json"
   rd(){ grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" 2>/dev/null | head -1 | sed -E 's/.*"([^"]*)"$/\1/'; }
   URL="${N8N_URL:-$(rd N8N_URL)}"; TOKEN="${N8N_TOKEN:-$(rd N8N_TOKEN)}"; URL="${URL%/}"
   ```
   Abort with a clear message if `URL`/`TOKEN` are empty or placeholders (`*YOUR-INSTANCE*`/`*PASTE_HERE*`).

2. Output directory (idempotent):
   ```bash
   DATE="$(date -u +%Y-%m-%d)"; OUT="$ROOT/workflows/backups/$DATE"; mkdir -p "$OUT"
   ```

3. Paginate `GET $URL/api/v1/workflows?limit=250` with `X-N8N-API-KEY: $TOKEN` until `nextCursor` is empty. Skip archived ones (`.isArchived == true`).

4. For each workflow: derive the slug from `.name` (lowercase, non-alphanumeric → `-`) and write `${OUT}/${id}-${slug}.json` (curl + jq). Use `--fail-with-body`.

5. Print summary: total workflows, total size, output folder.

## Rules
- Pure curl + jq + bash; no Node/Python. Never call a mutation tool `mcp__n8n-*`.
- Re-running on the same day overwrites — no extra date suffix.
- If the REST call fails, show the HTTP status and abort — do not write partial state.
