---
allowed-tools: Bash, Read
description: Saúde das execuções — taxa de falha + top 5 workflows que mais falham. Só leitura.
---

# /n8n-health — raio-x das execuções

Pega as últimas 200 execuções, agrupa por `workflowId`, calcula taxa de falha e ranqueia os 5 que mais falham. Read-only.

## Passos

1. Carregue credenciais (env ou `.claude/settings.local.json`):
   ```bash
   ROOT="${CLAUDE_PROJECT_DIR:-.}"; LOCAL="$ROOT/.claude/settings.local.json"
   rd(){ grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" 2>/dev/null | head -1 | sed -E 's/.*"([^"]*)"$/\1/'; }
   URL="${N8N_URL:-$(rd N8N_URL)}"; TOKEN="${N8N_TOKEN:-$(rd N8N_TOKEN)}"; URL="${URL%/}"
   ```
   Aborte se vazio/placeholder.

2. Saída idempotente: `OUT="$ROOT/docs/n8n-ops-log/health-$(date -u +%Y-%m-%d).md"; mkdir -p "$(dirname "$OUT")"`.

3. `curl -sS --fail-with-body -H "X-N8N-API-KEY: $TOKEN" "$URL/api/v1/executions?limit=200&includeData=false" > /tmp/n8n-exec.json`.

4. Resolva nomes via uma chamada a `$URL/api/v1/workflows?limit=250` → mapa id→name (jq).

5. Com jq, agrupe `.data[]` por `workflowId`; compute `total`, `failed` (sinal primário: `(.status // "") == "error"`), `failure_rate = failed/total`.

6. Renderize uma tabela markdown no stdout E grave em `$OUT` (sobrescreve). Colunas: `Workflow | Total | Falhas | Taxa`. Ordene por falhas desc, top 5. Cabeçalho com timestamp + taxa de falha geral. Traduza no nível de linguagem do `preferencias.json`.

## Regras
- Puro curl + jq + bash. Nunca mutação. Re-rodar no dia sobrescreve. Se 0 execuções, grave o arquivo com "_sem dados na janela_".
