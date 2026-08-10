# IMPORT-SPEC — isaque-v1

> **Mechanical** algorithm for planting the template into a freshly provisioned n8n instance. **Placeholder** model:
> the 18 JSONs in `workflows/` are already sanitized (0 secrets) and use `{{CRED:slug}}`, `{{WF:slug}}`, and
> `{{CONFIG}}`. `import-template.mjs` resolves everything. `manifest.yaml` is the source of truth.

## Status: ✅ DATA READY
18 workflows exported from live production + sanitized (mechanical + adversarial LLM + final scan; JSON 18/18
valid; 0 residual). `INSTALL.md` covers what @n8n-ops does manually. Only a **smoke E2E on a real n8n** remains.

## Invariant order

```
1. credentials → create the 6 credentials (manifest.required_credentials); store slug → new-id
2. schema      → apply DDL for tables (manifest.required_tables)  [DDL exported separately]
3. pass-1      → per workflow: resolve {{CRED:slug}}→id and {{CONFIG}}→tenant-value; import;
                 store {{WF:slug}} → new-id
4. pass-2      → per workflow: resolve {{WF:slug}}→new-id; REMOVE/ignore nodes with {{WF:_test_inert}};
                 PUT update
5. activate    → activate workflows with active:true (manifest.install_order)
6. post-install→ Z-API webhook, WhatsApp tags, errorWorkflow (see INSTALL.md)
7. smoke       → REAL E2E (manifest.smoke_test)
```

## Why placeholders (and not source IDs)

Sanitization requires **0 tenant data** in the template. So credential IDs and workflow references become placeholders by
**slug/logical name** (stable), and the importer resolves slug → new-id. Bonus: zero source IDs,
zero collision risk, and the template is readable/auditable.

## Placeholder categories

| Prefix | Resolved by | When |
|---|---|---|
| `{{CRED:slug}}` | ID of the created credential | pass-1 (before import) |
| `{{WF:slug}}` | ID of the imported workflow | pass-2 (after all imports) |
| `{{WF:_test_inert}}` | — | test routing node: **remove/ignore** |
| `{{ZAPI_*}}` `{{STORE_*}}` `{{NUVEMSHOP_STORE_ID}}` `{{CLIENT*}}` `{{TENANT_PHONE}}` `{{WEBHOOK_PATH}}` | tenant value (onboarding) | pass-1 |

## External dependency
`{{WF:correios-get-token}}` → `[Correios] Get Token` is **not** included in the set. Import it first (see INSTALL.md).
