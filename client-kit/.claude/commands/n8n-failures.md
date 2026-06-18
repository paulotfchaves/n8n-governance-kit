---
allowed-tools: Bash, Read
description: Triagem das últimas execuções com falha, agrupadas por workflow + padrão de erro. Só leitura.
---

# /n8n-failures — triagem de falhas

Pega as últimas 50 execuções com falha, agrupa por `workflowId` + mensagem de erro normalizada, e escreve uma tabela ranqueada. Read-only.

## Passos

1. Carregue credenciais (env ou `.claude/settings.local.json`):
   ```bash
   ROOT="${CLAUDE_PROJECT_DIR:-.}"; LOCAL="$ROOT/.claude/settings.local.json"
   rd(){ grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" 2>/dev/null | head -1 | sed -E 's/.*"([^"]*)"$/\1/'; }
   URL="${N8N_URL:-$(rd N8N_URL)}"; TOKEN="${N8N_TOKEN:-$(rd N8N_TOKEN)}"; URL="${URL%/}"
   ```
   Aborte se vazio/placeholder.

2. Saída: `OUT="$ROOT/docs/n8n-ops-log/failures-$(date -u +%Y-%m-%d).md"; mkdir -p "$(dirname "$OUT")"`.

3. Busque falhas (tente `status=error`; se a API rejeitar o filtro, filtre client-side):
   ```bash
   curl -sS --fail-with-body -H "X-N8N-API-KEY: $TOKEN" \
     "$URL/api/v1/executions?limit=50&status=error&includeData=true" > /tmp/n8n-failed.json
   ```

4. Resolva nomes via `$URL/api/v1/workflows?limit=250` → mapa id→name.

5. Com jq, agrupe por `(workflowId, erro_normalizado)`, onde `erro_normalizado` tira ids/uuids/timestamps (`gsub("[0-9a-f]{8,}";"…") | gsub("[0-9]+";"N")` sobre `.data.resultData.error.message`). Por grupo: `count`, `sample_error` (1ª msg crua), `last_failure` (max `stoppedAt`).

6. Tabela markdown no stdout E em `$OUT` (sobrescreve). Colunas: `Workflow | Qtde | Erro (amostra) | Última falha (UTC)`. Ordene por `count` desc. Corte a amostra em 120 chars. Explique no nível do `preferencias.json` + sugira o provável conserto.

## Regras
- Puro curl + jq + bash. Nunca mutação. Re-rodar no dia sobrescreve. Se 0 falhas, grave "_sem falhas na janela_" e saia.
