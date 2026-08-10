#!/usr/bin/env bash
# install.sh — installs the n8n-ops-kit into a Claude Code project.
# Usage: 'bash install.sh /path/to/my/project' and done.
#
# 5 guardrails:
#   1. Idempotency   — running twice neither duplicates nor corrupts
#   2. Backup        — never overwrites without saving the original first
#   3. Audit trail   — records everything in .n8n-ops-kit-install.log
#   4. Manual escape — --dry-run shows what would happen; confirmation required before applying
#   5. Atomic swap   — copies to staging and only swaps if EVERYTHING copied (failed cp leaves no hole)
set -uo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=0
DST=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -*) echo "Unknown flag: $arg"; exit 2 ;;
    *) DST="$arg" ;;
  esac
done

# ---- Guardrail 5 (validation) -------------------------------------------------
if [ -z "$DST" ]; then
  echo "Usage: bash install.sh <project-folder> [--dry-run]"
  echo "Ex:    bash install.sh ~/my-n8n-project"
  exit 2
fi
[ -d "$DST" ] || { echo "❌ Destination does not exist: $DST (create the folder first: mkdir -p $DST)"; exit 1; }
[ -f "$SRC/.mcp.json" ] && [ -d "$SRC/.claude" ] || { echo "❌ Incomplete source — run from inside client-kit."; exit 1; }

# squads/ does NOT get copied: it is an AIOX runtime concept; the native /n8n-ops is the agent.
ITEMS=(".claude" ".mcp.json" "CLAUDE.md" "AGENTS.md" "preferencias.json" ".gitignore" "knowledge" "memory" "rules")
TS="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
LOG="$DST/.n8n-ops-kit-install.log"
BACKUP_DIR="$DST/.n8n-ops-kit-backup-$TS"
STAGE="$DST/.n8n-ops-kit-stage-$TS"

echo "📦 n8n-ops-kit → $DST"
echo "   Items: ${ITEMS[*]}"
[ "$DRY_RUN" = "1" ] && echo "   (DRY-RUN: nothing will be written)"

# ---- Guardrail 4 (manual escape) --------------------------------------------
if [ "$DRY_RUN" = "0" ]; then
  printf "   Continue? (y/n) "; read -r ANSWER
  [ "$ANSWER" = "y" ] || { echo "Cancelled."; exit 0; }
fi

# ---- Guardrail 5 (staging: copy everything BEFORE touching the destination) ------------
if [ "$DRY_RUN" = "0" ]; then
  mkdir -p "$STAGE"
  for item in "${ITEMS[@]}"; do
    [ -e "$SRC/$item" ] || { echo "   ⚠️  skipping (not found in source): $item"; continue; }
    if ! cp -R "$SRC/$item" "$STAGE/$item"; then
      echo "❌ Failed to stage $item — aborting, destination INTACT."; rm -rf "$STAGE"; exit 1
    fi
  done
fi

# ---- Guardrails 1+2+3 (atomic swap, backup, audit) -------------------------
[ "$DRY_RUN" = "0" ] && echo "# install $TS" >> "$LOG"
for item in "${ITEMS[@]}"; do
  [ -e "$SRC/$item" ] || continue
  if [ -e "$DST/$item" ]; then
    echo "   ↻ backup: $item → $(basename "$BACKUP_DIR")/"
    if [ "$DRY_RUN" = "0" ]; then
      mkdir -p "$BACKUP_DIR"; cp -R "$DST/$item" "$BACKUP_DIR/"; rm -rf "$DST/$item"; echo "backup $item" >> "$LOG"
    fi
  fi
  echo "   ✓ installing: $item"
  if [ "$DRY_RUN" = "0" ]; then mv "$STAGE/$item" "$DST/$item"; echo "install $item" >> "$LOG"; fi
done
[ "$DRY_RUN" = "0" ] && rm -rf "$STAGE"

# ---- Runtime dirs (workflow backups + audit log) ----------------------
if [ "$DRY_RUN" = "0" ]; then
  mkdir -p "$DST/workflows/backups" "$DST/docs/n8n-ops-log"
  [ -d "$DST/.claude/hooks" ] && chmod +x "$DST/.claude/hooks/"*.sh 2>/dev/null || true
fi

# ---- Persistent config (resolves the volatile token) ---------------------------
# Claude Code injects env from .claude/settings.local.json (gitignore-able, do not version the token).
LOCAL="$DST/.claude/settings.local.json"
if [ "$DRY_RUN" = "0" ] && [ ! -f "$LOCAL" ]; then
  cat > "$LOCAL" <<'JSON'
{
  "$comment": "Fill in the 2 secrets below. N8N_URL and N8N_TOKEN are NOT the Railway token — they belong to YOUR n8n instance. Do NOT version this file.",
  "env": {
    "N8N_URL": "https://YOUR-INSTANCE.up.railway.app",
    "N8N_TOKEN": "PASTE_YOUR_N8N_API_KEY_HERE"
  }
}
JSON
  echo "   ✓ created: .claude/settings.local.json (fill in your 2 secrets)"
fi

echo
echo "✅ Installed."
[ -d "$BACKUP_DIR" ] && echo "   Originals saved in: $BACKUP_DIR"
cat <<'EOF'

──────────────────────────────────────────────────────────────
NEXT STEPS (one time) — note: these are TWO DIFFERENT secrets
──────────────────────────────────────────────────────────────
  N8N_URL   = your n8n instance address (returned by provisioning, e.g. https://xxx.up.railway.app)
  N8N_TOKEN = the N8N API key (NOT the Railway token!). To generate:
                open  <N8N_URL>/settings/api  →  "Create an API key"  →  copy it

  1. Edit  .claude/settings.local.json  and paste both values.
  2. Test the connection:  bash .claude/hooks/n8n-check.sh
  3. Open Claude Code in this folder and type:  /n8n-ops

— Nothing gets lost in a flow. Backup done, log written, atomic swap, persistent config.
EOF
