#!/usr/bin/env bash
# capture-failure.sh — PostToolUse: registra execuções/testes de n8n com ERRO numa fila de aprendizado.
# Best-effort, NUNCA bloqueia. Depois a Nova roda /aprender pra destilar em memory/learned/.
# É o "sempre registrar": toda falha cai aqui sem depender da boa-vontade do agente.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
QUEUE_DIR="$ROOT/docs/n8n-ops-log"
QUEUE="$QUEUE_DIR/learning-queue.jsonl"

PAYLOAD="$(cat 2>/dev/null || true)"

# Só captura se a resposta indicar ERRO REAL: isError:true, status error/failed/crashed,
# ou um OBJETO error ({...}). NÃO dispara em "error":"" (string vazia/benigna) → evita falso-positivo.
printf '%s' "$PAYLOAD" | grep -qiE '"isError"[[:space:]]*:[[:space:]]*true|"status"[[:space:]]*:[[:space:]]*"(error|failed|crashed)"|"error"[[:space:]]*:[[:space:]]*\{' || exit 0

TOOL="$(printf '%s' "$PAYLOAD" | grep -oE '"tool_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$TOOL" ] && TOOL="unknown"

# isola tool_input pra pegar o id do workflow (não de um node interno)
INPUT="$(printf '%s' "$PAYLOAD" | sed -E 's/.*"tool_input"[[:space:]]*:[[:space:]]*\{//' 2>/dev/null || true)"
[ -z "$INPUT" ] && INPUT="$PAYLOAD"
WID="$(printf '%s' "$INPUT" | grep -oE '"(workflowId|id)"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$WID" ] && WID="-"

# digest curto da mensagem de erro (sem despejar o payload inteiro)
ERR="$(printf '%s' "$PAYLOAD" | grep -oiE '"message"[[:space:]]*:[[:space:]]*"[^"]{1,160}"' | head -1 | sed -E 's/.*:[[:space:]]*"//; s/"$//' 2>/dev/null || true)"
ERR_ESC="$(printf '%s' "$ERR" | sed 's/\\/\\\\/g; s/"/\\"/g' 2>/dev/null || true)"

TS="$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo unknown)"
mkdir -p "$QUEUE_DIR" 2>/dev/null || true
printf '{"ts":"%s","tool":"%s","workflow_id":"%s","error":"%s","status":"open"}\n' "$TS" "$TOOL" "$WID" "$ERR_ESC" >> "$QUEUE" 2>/dev/null || true
exit 0
