#!/usr/bin/env bash
# n8n-check.sh — testa a conexão com a sua instância n8n ANTES de operar.
# Lê N8N_URL / N8N_TOKEN do ambiente ou de .claude/settings.local.json. Sem deps (sed/grep/curl).
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
LOCAL="$ROOT/.claude/settings.local.json"

read_json() { # $1 = chave
  [ -f "$LOCAL" ] || return 0
  grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" | head -1 | sed -E 's/.*"([^"]*)"$/\1/'
}

URL="${N8N_URL:-$(read_json N8N_URL)}"
TOKEN="${N8N_TOKEN:-$(read_json N8N_TOKEN)}"

fail() { echo "❌ $1"; exit 1; }

case "$URL" in
  ""|*SUA-INSTANCIA*) fail "N8N_URL não configurado. Edite .claude/settings.local.json com a URL da sua instância n8n." ;;
esac
case "$TOKEN" in
  ""|*COLE_AQUI*) fail "N8N_TOKEN não configurado. Gere em $URL/settings/api e cole em .claude/settings.local.json." ;;
esac
URL="${URL%/}"

echo "→ Testando $URL ..."
HEALTH="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$URL/healthz" 2>/dev/null || echo 000)"
[ "$HEALTH" = "200" ] || fail "instância não respondeu (HTTP $HEALTH em /healthz). Verifique a N8N_URL."
echo "  ✓ instância no ar"

API="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -H "X-N8N-API-KEY: $TOKEN" "$URL/api/v1/workflows?limit=1" 2>/dev/null || echo 000)"
case "$API" in
  200) echo "  ✓ token válido"; echo "✅ Conexão OK — pode usar /n8n-ops"; exit 0 ;;
  401|403) fail "token recusado (HTTP $API). Gere uma nova API key em $URL/settings/api." ;;
  *) fail "API não respondeu como esperado (HTTP $API)." ;;
esac
