---
allowed-tools: Bash, Read
description: Snapshot de todos os workflows (não arquivados) em workflows/backups/{data}/. Só leitura.
---

# /n8n-backup — backup completo dos workflows

Salva cada workflow de produção em `workflows/backups/{YYYY-MM-DD}/{id}-{slug}.json`. Read-only contra a REST API do n8n. Honra `rules/n8n-governance.md` (backup) — idempotente (re-rodar no mesmo dia sobrescreve, não duplica).

## Passos

1. Carregue as credenciais (env ou `.claude/settings.local.json`):
   ```bash
   ROOT="${CLAUDE_PROJECT_DIR:-.}"; LOCAL="$ROOT/.claude/settings.local.json"
   rd(){ grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" 2>/dev/null | head -1 | sed -E 's/.*"([^"]*)"$/\1/'; }
   URL="${N8N_URL:-$(rd N8N_URL)}"; TOKEN="${N8N_TOKEN:-$(rd N8N_TOKEN)}"; URL="${URL%/}"
   ```
   Aborte com mensagem clara se `URL`/`TOKEN` vazios ou placeholder (`*SUA-INSTANCIA*`/`*COLE_AQUI*`).

2. Diretório de saída (idempotente):
   ```bash
   DATE="$(date -u +%Y-%m-%d)"; OUT="$ROOT/workflows/backups/$DATE"; mkdir -p "$OUT"
   ```

3. Pagine `GET $URL/api/v1/workflows?limit=250` com `X-N8N-API-KEY: $TOKEN` até `nextCursor` vazio. Pule arquivados (`.isArchived == true`).

4. Para cada workflow: derive o slug de `.name` (minúsculas, não-alfanumérico → `-`) e grave `${OUT}/${id}-${slug}.json` (curl + jq). Use `--fail-with-body`.

5. Imprima resumo: total de workflows, tamanho total, pasta de saída.

## Regras
- Puro curl + jq + bash; sem Node/Python. Nunca chame tool de mutação `mcp__n8n-*`.
- Re-rodar no mesmo dia sobrescreve — sem sufixo de data extra.
- Se a REST falhar, mostre o HTTP status e aborte — não grave estado parcial.
