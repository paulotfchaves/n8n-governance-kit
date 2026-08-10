#!/usr/bin/env bash
# n8n-check.sh — tests the connection to your n8n instance BEFORE operating.
# Reads N8N_URL / N8N_TOKEN from the environment or from .claude/settings.local.json. No extra deps (sed/grep/curl).
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
LOCAL="$ROOT/.claude/settings.local.json"

read_json() { # $1 = key
  [ -f "$LOCAL" ] || return 0
  grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" | head -1 | sed -E 's/.*"([^"]*)"$/\1/'
}

URL="${N8N_URL:-$(read_json N8N_URL)}"
TOKEN="${N8N_TOKEN:-$(read_json N8N_TOKEN)}"

fail() { echo "❌ $1"; exit 1; }

case "$URL" in
  ""|*SUA-INSTANCIA*|*YOUR-INSTANCE*) fail "N8N_URL not configured. Edit .claude/settings.local.json with your n8n instance URL." ;;
esac
case "$TOKEN" in
  ""|*COLE_AQUI*|*PASTE_YOUR*) fail "N8N_TOKEN not configured. Generate it at $URL/settings/api and paste it in .claude/settings.local.json." ;;
esac
URL="${URL%/}"

echo "→ Testing $URL ..."
HEALTH="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$URL/healthz" 2>/dev/null || echo 000)"
[ "$HEALTH" = "200" ] || fail "instance did not respond (HTTP $HEALTH at /healthz). Check N8N_URL."
echo "  ✓ instance is up"

API="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -H "X-N8N-API-KEY: $TOKEN" "$URL/api/v1/workflows?limit=1" 2>/dev/null || echo 000)"
case "$API" in
  200) echo "  ✓ token valid"; echo "✅ Connection OK — you can use /n8n-ops"; exit 0 ;;
  401|403) fail "token rejected (HTTP $API). Generate a new API key at $URL/settings/api." ;;
  *) fail "API did not respond as expected (HTTP $API)." ;;
esac
