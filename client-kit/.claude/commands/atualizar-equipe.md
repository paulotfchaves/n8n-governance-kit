---
description: Busca e aplica as atualizações mensais de workflows/integrações (Produto 2), pelo fluxo isolado.
---

# 🔄 /atualizar-equipe — atualização mensal governada

Puxa do servidor da Equipe Invisível as novidades do mês e aplica no SEU n8n com segurança (fluxo isolado), sem você abrir o n8n. **Seu token Railway nunca sai da sua máquina** — só workflows/conhecimento vêm do servidor.

## Passos (a Nova segue isto)

1. **Identidade.** Leia `.equipe/identity.json` (`provisioning_id`, `control_url`, `update_token`) e `.equipe/version.json` (`applied_updates`). Se faltar `.equipe/`, avise que o kit não tem identidade (instalado fora do provisionamento) e pare.

2. **Versão atual.** `current_version` = última entrada de `applied_updates`. Se `applied_updates` estiver vazio (primeira atualização), envie `null`.

3. **Consultar o servidor** (o `update_token` é seu — nunca o exponha no chat):
   ```bash
   ID="$(grep -o '"provisioning_id"[^,]*' .equipe/identity.json | sed -E 's/.*"([^"]*)"$/\1/')"
   TOKEN="$(grep -o '"update_token"[^,]*' .equipe/identity.json | sed -E 's/.*"([^"]*)"$/\1/')"
   URL="$(grep -o '"control_url"[^,]*' .equipe/identity.json | sed -E 's/.*"([^"]*)"$/\1/')"
   curl -s -X POST "$URL/api/atualizar" -H "authorization: Bearer $TOKEN" \
     -H 'content-type: application/json' \
     -d "{\"provisioning_id\":\"$ID\",\"current_version\":$CURRENT}"   # $CURRENT = "2026-06" ou null
   ```
   - `401` → token inválido (identidade corrompida). `403` → assinatura inativa (renove na hub.la).
   - `{ "atualizado": true }` → **já está atualizado**. Encerre.
   - `{ "version": "2026-07", "artifacts": {...}, "changelog": "..." }` → há update.

4. **Mostrar o changelog** no nível de linguagem do `preferencias.json` e perguntar se quer aplicar agora.

5. **Aplicar pelo fluxo isolado.** Para cada workflow novo/alterado em `artifacts.workflows`, rode o **`/promover`** (duplicar → testar → backup → promover) — nunca aplique direto. Atualize `knowledge/` e `skills/` locais com `artifacts.knowledge`/`artifacts.skills`.

6. **Registrar.** Adicione a `version` em `.equipe/version.json` → `applied_updates`. Confirme: *"Atualizado para {version}. Apliquei N workflow(s) pelo fluxo isolado."*

## Regras
- **Nada toca produção sem o fluxo isolado** (`/promover`). Validação só conta E2E real.
- Se um workflow falhar no teste, **não promova** esse; registre o aprendizado (`/aprender`) e siga com os que passaram.
- `update_token` nunca vai pro chat nem é commitado (vive em `.equipe/`, gitignored).
