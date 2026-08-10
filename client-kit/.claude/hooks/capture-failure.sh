#!/usr/bin/env bash
# capture-failure.sh — PostToolUse: records n8n executions/tests with ERRORS to a learning queue.
# Best-effort, NEVER blocks. Then Nova runs /aprender to distill them into memory/learned/.
# This is the "always record" gate: every failure lands here without relying on the agent's goodwill.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
QUEUE_DIR="$ROOT/docs/n8n-ops-log"
QUEUE="$QUEUE_DIR/learning-queue.jsonl"

PAYLOAD="$(cat 2>/dev/null || true)"

# Only captures if the response indicates a REAL ERROR: isError:true, status error/failed/crashed,
# or an error OBJECT ({...}). Does NOT trigger on "error":"" (empty/benign string) → avoids false positives.
printf '%s' "$PAYLOAD" | grep -qiE '"isError"[[:space:]]*:[[:space:]]*true|"status"[[:space:]]*:[[:space:]]*"(error|failed|crashed)"|"error"[[:space:]]*:[[:space:]]*\{' || exit 0

TOOL="$(printf '%s' "$PAYLOAD" | grep -oE '"tool_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$TOOL" ] && TOOL="unknown"

# isolate tool_input to get the workflow id (not an internal node id)
INPUT="$(printf '%s' "$PAYLOAD" | sed -E 's/.*"tool_input"[[:space:]]*:[[:space:]]*\{//' 2>/dev/null || true)"
[ -z "$INPUT" ] && INPUT="$PAYLOAD"
WID="$(printf '%s' "$INPUT" | grep -oE '"(workflowId|id)"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$WID" ] && WID="-"

# short digest of the error message (without dumping the entire payload)
ERR="$(printf '%s' "$PAYLOAD" | grep -oiE '"message"[[:space:]]*:[[:space:]]*"[^"]{1,160}"' | head -1 | sed -E 's/.*:[[:space:]]*"//; s/"$//' 2>/dev/null || true)"
ERR_ESC="$(printf '%s' "$ERR" | sed 's/\\/\\\\/g; s/"/\\"/g' 2>/dev/null || true)"

TS="$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo unknown)"
mkdir -p "$QUEUE_DIR" 2>/dev/null || true
printf '{"ts":"%s","tool":"%s","workflow_id":"%s","error":"%s","status":"open"}\n' "$TS" "$TOOL" "$WID" "$ERR_ESC" >> "$QUEUE" 2>/dev/null || true
exit 0
