#!/usr/bin/env bash
# learn-gate.sh — Stop hook: WARNS (never blocks) if there are n8n failures not yet converted into learnings.
# Soft by product decision: does not trap the non-technical user; the "always record" gate is the automatic
# capture (capture-failure.sh) + governance. This hook just reminds you to run /aprender to close the loop.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
QUEUE="$ROOT/docs/n8n-ops-log/learning-queue.jsonl"
[ -f "$QUEUE" ] || exit 0

OPEN="$(grep -c '"status":"open"' "$QUEUE" 2>/dev/null || true)"
[ -z "$OPEN" ] && OPEN=0

if [ "$OPEN" -gt 0 ] 2>/dev/null; then
  printf '{"systemMessage":"💡 There are %s n8n failure(s) not yet converted into learnings — run /aprender to record them in memory/learned/ and avoid repeating the mistake."}\n' "$OPEN"
fi
exit 0
