---
allowed-tools: Bash, Read
description: Execution health — failure rate + top 5 most-failing workflows. Read-only.
---

# /n8n-health — execution health check

Fetches the last 200 executions, groups by `workflowId`, calculates failure rate, and ranks the top 5 that fail the most. Read-only.

## Steps

1. Load credentials (env or `.claude/settings.local.json`):
   ```bash
   ROOT="${CLAUDE_PROJECT_DIR:-.}"; LOCAL="$ROOT/.claude/settings.local.json"
   rd(){ grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" 2>/dev/null | head -1 | sed -E 's/.*"([^"]*)"$/\1/'; }
   URL="${N8N_URL:-$(rd N8N_URL)}"; TOKEN="${N8N_TOKEN:-$(rd N8N_TOKEN)}"; URL="${URL%/}"
   ```
   Abort if empty/placeholder.

2. Idempotent output: `OUT="$ROOT/docs/n8n-ops-log/health-$(date -u +%Y-%m-%d).md"; mkdir -p "$(dirname "$OUT")"`.

3. `curl -sS --fail-with-body -H "X-N8N-API-KEY: $TOKEN" "$URL/api/v1/executions?limit=200&includeData=false" > /tmp/n8n-exec.json`.

4. Resolve names via a single call to `$URL/api/v1/workflows?limit=250` → id→name map (jq).

5. Using jq, group `.data[]` by `workflowId`; compute `total`, `failed` (primary signal: `(.status // "") == "error"`), `failure_rate = failed/total`.

6. Render a markdown table to stdout AND write to `$OUT` (overwrites). Columns: `Workflow | Total | Failures | Rate`. Sort by failures desc, top 5. Header with timestamp + overall failure rate. Translate at the language level from `preferencias.json`.

## Rules
- Pure curl + jq + bash. No mutations. Re-running on the same day overwrites. If 0 executions, write the file with "_no data in window_".
