#!/usr/bin/env bash
# auto-backup.sh — PreToolUse: snapshot do workflow ANTES de mutar, em workflows/backups/.
# Best-effort: NUNCA bloqueia (mesma filosofia do audit). Le N8N_URL/N8N_TOKEN de env ou settings.local.json.
# BACKUP_DRY_RUN=1 → imprime o path que salvaria e sai (p/ teste), sem curl.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
LOCAL="$ROOT/.claude/settings.local.json"
OUT_DIR="$ROOT/workflows/backups"

read_json() { # $1 = chave
  [ -f "$LOCAL" ] || return 0
  grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" | head -1 | sed -E 's/.*"([^"]*)"$/\1/'
}

PAYLOAD="$(cat 2>/dev/null || true)"
INPUT="$(printf '%s' "$PAYLOAD" | sed -E 's/.*"tool_input"[[:space:]]*:[[:space:]]*\{//' 2>/dev/null || true)"
[ -z "$INPUT" ] && INPUT="$PAYLOAD"
WID="$(printf '%s' "$INPUT" | grep -oE '"(workflowId|id)"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$WID" ] && exit 0   # sem id (ex: create) → nada a backupar
case "$WID" in */*|*..*) exit 0 ;; esac   # id suspeito (path traversal) → aborta best-effort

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
[ -s "$OUT" ] || rm -f "$OUT" 2>/dev/null || true   # remove backup vazio/erro
exit 0
