# Installing Isaque v1 — @n8n-ops guide

> A system of **18 workflows** (WhatsApp customer service + AI + memory), exported from production and
> **sanitized** (0 tenant secrets). `manifest.yaml` is the machine-readable source of truth.
> `import-template.mjs` automates the bulk of the work; this guide covers what requires manual steps or decisions.

## Prerequisites (BEFORE importing)

1. **n8n running** with an API key (N8N_URL + N8N_TOKEN).
2. **6 credentials** created (the importer creates them; see `manifest.required_credentials`):
   `postgres-loja`, `redis-loja`, `openai-loja`, `openai-inbound-loja`, `zapi-loja`, `nuvemshop-loja`.
3. **Postgres schema** applied — tables `isaque_conversations`, `isaque_handoffs`, `isaque_messages`,
   `isaque_tool_calls`, `faq`, `app_config`, and the memory table `n8n_chat_histories_{{CLIENT}}`.
   ⚠️ **The DDL is not in the JSONs** — export the schema separately from the source Postgres.
4. **External dependency**: import `[Correios] Get Token` FIRST (the `Calcular Frete` workflow calls it).
   It is not part of the Isaque set — export + sanitize it separately.

## Per-tenant config (replace the `{{PLACEHOLDERS}}`)

Collected during onboarding and injected by the importer. Critical (`required: true` in manifest):

| Placeholder | What it is |
|---|---|
| `{{ZAPI_INSTANCE_ID}}` `{{ZAPI_TOKEN}}` `{{ZAPI_CLIENT_TOKEN}}` | client Z-API instance credentials (hardcoded in URLs/Code — that is why they become config, not just a credential) |
| `{{NUVEMSHOP_STORE_ID}}` | Nuvemshop account ID (in `tiendanube.com/v1/<id>`) |
| `{{CLIENT}}` `{{CLIENT_CHAT_TABLE}}` `{{WEBHOOK_PATH}}` | client slug, memory table, webhook path |
| `{{TENANT_PHONE}}` `{{STORE_ADDRESS}}` `{{STORE_CEP}}` `{{STORE_LAT}}` `{{STORE_LNG}}` `{{STORE_HOURS}}` `{{STORE_EMAIL}}` | store data (contact, location for send-location, shipping, hours) |

## Import order (deps → entrypoint)

See `manifest.install_order` (already topologically sorted): Z-API Helper + tools first →
Orchestrator → Formatter/Handoff → **Inbound last** (entrypoint). The importer performs **ID-remap**:
resolves `{{CRED:slug}}` → created credential ID, and `{{WF:slug}}` → imported workflow ID.

> `[TEST]` refs have been neutralized as `{{WF:_test_inert}}` — the importer **ignores** these routing nodes
> (they were test paths from the original build; they do not exist in a clean install).

## Post-install (manual steps for @n8n-ops)

1. **Z-API webhook**: point the instance dashboard to `{{N8N_INSTANCE_URL}}/webhook/{{WEBHOOK_PATH}}`.
2. **WhatsApp Business tags**: recreate Support / In Service / Waiting (hardcoded IDs break on a new account).
3. **Error Handler**: attach `[Isaque] Error Handler` as `settings.errorWorkflow` on the activated workflows.

## Smoke test (REAL E2E — SDK/pin does not count)

- `send-text` → Z-API returns 200
- inbound roundtrip → webhook → orchestrator replies on WhatsApp
- handoff gate → `isaque_conversations.status` blocks the bot during human service

✅ **Status (2026-06-17):** import **VALIDATED E2E** against a real provisioned n8n — 6 credentials +
18 workflows + 2-pass ID-remap, 0 errors. Only the **functional smoke** remains (with real Z-API/OpenAI/
Nuvemshop client keys) + the post-install steps above (webhook/tags/errorWorkflow).
