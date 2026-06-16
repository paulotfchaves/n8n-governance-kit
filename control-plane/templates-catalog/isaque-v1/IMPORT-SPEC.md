# IMPORT-SPEC — isaque-v1

> Algoritmo **mecânico** para plantar o template num n8n recém-provisionado. Modelo de **placeholders**:
> os 18 JSONs em `workflows/` já estão sanitizados (0 segredo) e usam `{{CRED:slug}}`, `{{WF:slug}}` e
> `{{CONFIG}}`. O `import-template.mjs` resolve tudo. `manifest.yaml` é a fonte de verdade.

## Estado: ✅ DADO PRONTO
18 workflows exportados do prod vivo + sanitizados (mecânico + LLM adversarial + scan final; JSON 18/18
válido; residual 0). `INSTALL.md` cobre o que o @n8n-ops faz à mão. Falta só o **smoke E2E num n8n real**.

## Ordem invariante

```
1. credentials → cria as 6 credenciais (manifest.required_credentials); guarda slug → id-novo
2. schema      → aplica DDL das tabelas (manifest.required_tables)  [DDL exportado à parte]
3. pass-1      → por workflow: resolve {{CRED:slug}}→id e {{CONFIG}}→valor-do-tenant; importa;
                 guarda {{WF:slug}} → id-novo
4. pass-2      → por workflow: resolve {{WF:slug}}→id-novo; REMOVE/ignora nós com {{WF:_test_inert}};
                 PUT update
5. activate    → ativa os workflows com active:true (manifest.install_order)
6. post-install→ webhook Z-API, tags WhatsApp, errorWorkflow (ver INSTALL.md)
7. smoke       → E2E REAL (manifest.smoke_test)
```

## Por que placeholders (e não ids de origem)

Sanitização exige **0 dado de tenant** no template. Então cred-ids e wf-refs viram placeholders por
**slug/nome lógico** (estáveis), e o importer resolve por slug → id-novo. Bônus: zero id de origem,
zero risco de colisão, e o template é legível/auditável.

## Categorias de placeholder

| Prefixo | Resolvido por | Quando |
|---|---|---|
| `{{CRED:slug}}` | id da credencial criada | pass-1 (antes do import) |
| `{{WF:slug}}` | id do workflow importado | pass-2 (depois de todos importados) |
| `{{WF:_test_inert}}` | — | nó-rota de teste: **remover/ignorar** |
| `{{ZAPI_*}}` `{{STORE_*}}` `{{NUVEMSHOP_STORE_ID}}` `{{CLIENT*}}` `{{TENANT_PHONE}}` `{{WEBHOOK_PATH}}` | valor do tenant (onboarding) | pass-1 |

## Dependência externa
`{{WF:correios-get-token}}` → `[Correios] Get Token` **não** está no set. Importar antes (ver INSTALL.md).
