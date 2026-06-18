#!/usr/bin/env bash
# learn-gate.sh — Stop hook: AVISA (nunca bloqueia) se há falhas n8n não convertidas em aprendizado.
# Soft por decisão de produto: não prende o leigo; o gate "sempre registrar" é a captura automática
# (capture-failure.sh) + a governança. Aqui só lembra de rodar /aprender pra fechar o loop.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
QUEUE="$ROOT/docs/n8n-ops-log/learning-queue.jsonl"
[ -f "$QUEUE" ] || exit 0

OPEN="$(grep -c '"status":"open"' "$QUEUE" 2>/dev/null || true)"
[ -z "$OPEN" ] && OPEN=0

if [ "$OPEN" -gt 0 ] 2>/dev/null; then
  printf '{"systemMessage":"💡 Há %s falha(s) de n8n não convertida(s) em aprendizado — rode /aprender pra registrar em memory/learned/ e evitar repetir o erro."}\n' "$OPEN"
fi
exit 0
