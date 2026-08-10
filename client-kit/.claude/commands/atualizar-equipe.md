---
description: Fetches and applies monthly workflow/integration updates (Product 2) through the isolated flow.
---

# 🔄 /atualizar-equipe — governed monthly update

Pulls the month's changes from the n8n-governance-kit server and applies them to YOUR n8n safely (isolated flow), without you opening n8n. **Your Railway token never leaves your machine** — only workflows/knowledge come from the server.

## Steps (Nova follows this)

1. **Identity.** Read `.equipe/identity.json` (`provisioning_id`, `control_url`, `update_token`) and `.equipe/version.json` (`applied_updates`). If `.equipe/` is missing, warn that the kit has no identity (installed outside of provisioning) and stop.

2. **Current version.** `current_version` = last entry in `applied_updates`. If `applied_updates` is empty (first update), send `null`.

3. **Query the server** (`update_token` is yours — never expose it in the chat):
   ```bash
   ID="$(grep -o '"provisioning_id"[^,]*' .equipe/identity.json | sed -E 's/.*"([^"]*)"$/\1/')"
   TOKEN="$(grep -o '"update_token"[^,]*' .equipe/identity.json | sed -E 's/.*"([^"]*)"$/\1/')"
   URL="$(grep -o '"control_url"[^,]*' .equipe/identity.json | sed -E 's/.*"([^"]*)"$/\1/')"
   curl -s -X POST "$URL/api/atualizar" -H "authorization: Bearer $TOKEN" \
     -H 'content-type: application/json' \
     -d "{\"provisioning_id\":\"$ID\",\"current_version\":$CURRENT}"   # $CURRENT = "2026-06" or null
   ```
   - `401` → invalid token (corrupted identity). `403` → inactive subscription (renew at hub.la).
   - `{ "atualizado": true }` → **already up to date**. Stop.
   - `{ "version": "2026-07", "artifacts": {...}, "changelog": "..." }` → update available.

4. **Show the changelog** at the language level from `preferencias.json` and ask whether to apply now.

5. **Apply via the isolated flow.** For each new/changed workflow in `artifacts.workflows`, run **`/promover`** (duplicate → test → backup → promote) — never apply directly. Update local `knowledge/` and `skills/` with `artifacts.knowledge`/`artifacts.skills`.

6. **Record.** Add the `version` to `.equipe/version.json` → `applied_updates`. Confirm: *"Updated to {version}. Applied N workflow(s) via the isolated flow."*

## Rules
- **Nothing touches production without the isolated flow** (`/promover`). Validation only counts as real E2E.
- If a workflow fails the test, **do not promote** it; record the learning (`/aprender`) and continue with the ones that passed.
- `update_token` never goes into the chat or gets committed (lives in `.equipe/`, gitignored).
