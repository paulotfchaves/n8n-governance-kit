#!/usr/bin/env bash
# preferencias-gate.sh — PreToolUse: bloqueia MUTAÇÕES n8n até preferencias.json estar preenchido.
# Exit 2 = Claude Code BLOQUEIA a tool e mostra a mensagem (stderr) ao usuário.
# Leitura (list/get/search/health) NÃO passa por aqui (matcher só pega mutações) — então a Nova
# ainda inspeciona e roda /configurar antes de qualquer mudança.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
PREF="$ROOT/preferencias.json"

if [ ! -f "$PREF" ] || ! grep -qE '"preenchido"[[:space:]]*:[[:space:]]*true' "$PREF" 2>/dev/null; then
  echo "🔒 Antes de modificar qualquer automação, rode /configurar — assim a Nova fala no seu nível (preferencias.json ainda não está preenchido)." >&2
  exit 2
fi
exit 0
