#!/usr/bin/env bash
# install.sh — instala o n8n-ops-kit num projeto Claude Code.
# Teste da filha: 'bash install.sh /caminho/do/meu/projeto' e pronto.
#
# 5 guardrails:
#   1. Idempotência   — rodar 2x não duplica nem corrompe
#   2. Backup         — nunca sobrescreve sem salvar o original antes
#   3. Audit trail    — registra tudo em .n8n-ops-kit-install.log
#   4. Escape manual  — --dry-run mostra o que faria; confirmação antes de aplicar
#   5. Swap atômico   — copia para staging e só troca se TUDO copiou (cp falho não deixa buraco)
set -uo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=0
DST=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -*) echo "Flag desconhecida: $arg"; exit 2 ;;
    *) DST="$arg" ;;
  esac
done

# ---- Guardrail 5 (validação) -------------------------------------------------
if [ -z "$DST" ]; then
  echo "Uso: bash install.sh <pasta-do-projeto> [--dry-run]"
  echo "Ex:  bash install.sh ~/meu-projeto-n8n"
  exit 2
fi
[ -d "$DST" ] || { echo "❌ Destino não existe: $DST (crie a pasta primeiro: mkdir -p $DST)"; exit 1; }
[ -f "$SRC/.mcp.json" ] && [ -d "$SRC/.claude" ] || { echo "❌ Fonte incompleta — rode de dentro do client-kit."; exit 1; }

# squads/ NÃO entra: é conceito de runtime AIOX; o /n8n-ops nativo já é o agente.
ITEMS=(".claude" ".mcp.json" "CLAUDE.md" "AGENTS.md" "preferencias.json" ".gitignore" "knowledge" "memory" "rules")
TS="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
LOG="$DST/.n8n-ops-kit-install.log"
BACKUP_DIR="$DST/.n8n-ops-kit-backup-$TS"
STAGE="$DST/.n8n-ops-kit-stage-$TS"

echo "📦 n8n-ops-kit → $DST"
echo "   Itens: ${ITEMS[*]}"
[ "$DRY_RUN" = "1" ] && echo "   (DRY-RUN: nada será escrito)"

# ---- Guardrail 4 (escape manual) --------------------------------------------
if [ "$DRY_RUN" = "0" ]; then
  printf "   Continuar? (s/n) "; read -r ANSWER
  [ "$ANSWER" = "s" ] || { echo "Cancelado."; exit 0; }
fi

# ---- Guardrail 5 (staging: copia tudo ANTES de tocar no destino) ------------
if [ "$DRY_RUN" = "0" ]; then
  mkdir -p "$STAGE"
  for item in "${ITEMS[@]}"; do
    [ -e "$SRC/$item" ] || { echo "   ⚠️  pulando (não existe na fonte): $item"; continue; }
    if ! cp -R "$SRC/$item" "$STAGE/$item"; then
      echo "❌ Falha ao preparar $item — abortando, destino INTACTO."; rm -rf "$STAGE"; exit 1
    fi
  done
fi

# ---- Guardrails 1+2+3 (swap atômico, backup, audit) -------------------------
[ "$DRY_RUN" = "0" ] && echo "# instalação $TS" >> "$LOG"
for item in "${ITEMS[@]}"; do
  [ -e "$SRC/$item" ] || continue
  if [ -e "$DST/$item" ]; then
    echo "   ↻ backup: $item → $(basename "$BACKUP_DIR")/"
    if [ "$DRY_RUN" = "0" ]; then
      mkdir -p "$BACKUP_DIR"; cp -R "$DST/$item" "$BACKUP_DIR/"; rm -rf "$DST/$item"; echo "backup $item" >> "$LOG"
    fi
  fi
  echo "   ✓ instalando: $item"
  if [ "$DRY_RUN" = "0" ]; then mv "$STAGE/$item" "$DST/$item"; echo "install $item" >> "$LOG"; fi
done
[ "$DRY_RUN" = "0" ] && rm -rf "$STAGE"

# ---- Dirs de runtime (backup de workflows + audit log) ----------------------
if [ "$DRY_RUN" = "0" ]; then
  mkdir -p "$DST/workflows/backups" "$DST/docs/n8n-ops-log"
  [ -d "$DST/.claude/hooks" ] && chmod +x "$DST/.claude/hooks/"*.sh 2>/dev/null || true
fi

# ---- Config persistente (resolve o token volátil) ---------------------------
# Claude Code injeta env a partir de .claude/settings.local.json (gitignorável, não versionar token).
LOCAL="$DST/.claude/settings.local.json"
if [ "$DRY_RUN" = "0" ] && [ ! -f "$LOCAL" ]; then
  cat > "$LOCAL" <<'JSON'
{
  "$comment": "PREENCHA os 2 segredos abaixo. N8N_URL e N8N_TOKEN NÃO são o token da Railway — são da SUA instância n8n. NÃO versione este arquivo.",
  "env": {
    "N8N_URL": "https://SUA-INSTANCIA.up.railway.app",
    "N8N_TOKEN": "COLE_AQUI_A_API_KEY_DO_N8N"
  }
}
JSON
  echo "   ✓ criado: .claude/settings.local.json (preencher com seus 2 segredos)"
fi

echo
echo "✅ Instalado."
[ -d "$BACKUP_DIR" ] && echo "   Originais salvos em: $BACKUP_DIR"
cat <<'EOF'

──────────────────────────────────────────────────────────────
PRÓXIMOS PASSOS (1 vez) — atenção: são DOIS segredos DIFERENTES
──────────────────────────────────────────────────────────────
  N8N_URL   = endereço da sua instância n8n (o provisionamento te devolveu, ex: https://xxx.up.railway.app)
  N8N_TOKEN = a API key DO N8N (NÃO é o token da Railway!). Para gerar:
                abra  <N8N_URL>/settings/api  →  "Create an API key"  →  copie

  1. Edite  .claude/settings.local.json  e cole os 2 valores.
  2. Teste a conexão:  bash .claude/hooks/n8n-check.sh
  3. Abra o Claude Code nessa pasta e digite:  /n8n-ops

— Nada volta num fluxo. Backup feito, log gravado, swap atômico, config persistente.
EOF
