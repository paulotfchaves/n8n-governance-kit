#!/usr/bin/env bash
# audit-n8n-mutation.sh [pre|post] — logs every n8n mutation to docs/n8n-ops-log/.
# Guardrail: NEVER blocks. No `set -e` (an I/O failure must not abort the user's operation).
# Path anchored to $CLAUDE_PROJECT_DIR (does not depend on cwd).
set -u

PHASE="${1:-pre}"
ROOT="${CLAUDE_PROJECT_DIR:-.}"
LOG_DIR="$ROOT/docs/n8n-ops-log"
mkdir -p "$LOG_DIR" 2>/dev/null || true
DAY="$(date -u +%Y-%m-%d 2>/dev/null || echo unknown)"
TS="$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo unknown)"
LOG="$LOG_DIR/${DAY}-ops-log.md"

PAYLOAD="$(cat 2>/dev/null || true)"
TOOL="$(printf '%s' "$PAYLOAD" | grep -oE '"tool_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$TOOL" ] && TOOL="unknown"
# target id (workflow/credential), if present in the payload
TARGET="$(printf '%s' "$PAYLOAD" | grep -oE '"(id|workflowId)"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$TARGET" ] && TARGET="-"
# status (post only): look for success/error in the tool_response
STATUS="$PHASE"
if [ "$PHASE" = "post" ]; then
  if printf '%s' "$PAYLOAD" | grep -qiE '"(error|isError)"[[:space:]]*:[[:space:]]*(true|")'; then STATUS="post:error"; else STATUS="post:ok"; fi
fi

if [ ! -f "$LOG" ]; then
  printf '# n8n-ops log — %s\n\n| Timestamp (UTC) | Tool | Target | Status |\n|---|---|---|---|\n' "$DAY" > "$LOG" 2>/dev/null || true
fi
printf '| %s | %s | %s | %s |\n' "$TS" "$TOOL" "$TARGET" "$STATUS" >> "$LOG" 2>/dev/null || true

exit 0
