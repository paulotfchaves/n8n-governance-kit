# IMPORT-SPEC — isaque-v1

> Algoritmo **mecânico** (zero ID hardcoded) para plantar o template num n8n recém-provisionado.
> Adaptado do cliente-b. Cada passo é idempotente (recurso existe → reusa/skip).

## Ordem invariante

```
1. credentials  → cria as credenciais (manifest.required_credentials), resolvendo valores do
                  provisionamento (postgres/redis do Railway) e dos inputs do onboarding (openai/zapi)
2. schema       → aplica schema.sql no Postgres da loja
3. seeds        → carrega seeds (ex: faq.sql gerado no onboarding)
4. workflows    → importa os JSONs + ID-REMAP (2 passos, abaixo)
5. activate     → ativa os workflows marcados como ativos no manifest
6. smoke        → roda o smoke_test do manifest (E2E REAL — SDK validation não conta)
```

Falhar em qualquer passo → aborta e reporta (o passo é re-executável com idempotência).

## ID-REMAP (o que torna o template reusável, sem IDs chumbados)

Workflows exportados carregam IDs do ambiente de origem (credenciais + referências cruzadas entre
workflows). Trocar por busca-e-substitui quebra. O algoritmo correto é em **2 passos**:

```
Passo 1 — importar e mapear:
  para cada workflow JSON:
    - troque cada referência de credencial: <id-origem> → <novo-id> (lookup por SLUG, ver manifest)
    - POST o workflow → guarde logical_name → novo_id
Passo 2 — religar referências cruzadas:
  para cada workflow importado:
    - encontre nós que apontam para outro workflow (executeWorkflow / toolWorkflow):
        workflowId.value <id-origem> → novo_id (lookup pelo logical_name)
    - PUT o workflow atualizado
```

Resultado: **0 IDs de origem** sobram. Funciona em qualquer instância.

## Credenciais — resolução por slug (não por id)

O manifest mapeia `<slug> → <id-de-origem>`. Na importação, cada referência de credencial no JSON é
trocada pelo id NOVO criado neste n8n para aquele slug. Slugs do isaque-v1:

| slug | tipo | origem do valor |
|------|------|-----------------|
| postgres-loja | postgres | extraído de `DATABASE_PUBLIC_URL` (Railway) |
| redis-loja | redis | extraído de `REDIS_PUBLIC_URL` (Railway) |
| openai-loja | openAiApi | input do onboarding |
| zapi-loja | httpHeaderAuth | input do onboarding (Z-API client token) |
| n8n-api-internal | httpHeaderAuth | API key gerada nesta instância |

## ⚠️ Passo de DADO pendente

`workflows/*.json` (os fluxos do Isaque) ainda **não** estão neste diretório. Eles precisam ser:
1. **Exportados** do n8n de produção via `@n8n-ops` (operação governada: backup/export).
2. **Sanitizados** pelo protocolo (`docs/sanitization-protocol.md`): IDs/telefones/instância → placeholders.
3. Colocados em `workflows/` com `logical_name` batendo no `manifest.workflows`.

Até isso, o `import-template.mjs` roda só em `--dry-run` (valida o plano, não importa).
