#!/usr/bin/env bash
# preferencias-gate.sh — PreToolUse: blocks n8n MUTATIONS until preferencias.json is filled in.
# Exit 2 = Claude Code BLOCKS the tool and shows the message (stderr) to the user.
# Read-only operations (list/get/search/health) do NOT go through this hook (the matcher only catches
# mutations) — so Nova can still inspect and run /configurar before any change.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
PREF="$ROOT/preferencias.json"

# normalise (strip all whitespace, incl. line breaks) before checking — robust to multi-line JSON
if [ ! -f "$PREF" ] || ! tr -d '[:space:]' < "$PREF" 2>/dev/null | grep -q '"preenchido":true'; then
  echo "🔒 Before modifying any automation, run /configurar — so Nova speaks at your level (preferencias.json is not filled in yet)." >&2
  exit 2
fi
exit 0
