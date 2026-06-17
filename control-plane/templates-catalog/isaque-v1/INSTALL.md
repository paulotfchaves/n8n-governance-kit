# Instalar o Isaque v1 — guia do @n8n-ops

> Sistema de **18 workflows** (atendimento WhatsApp + IA + memória), exportado de produção e
> **sanitizado** (0 segredo de tenant). `manifest.yaml` é a fonte de verdade machine-readable.
> O `import-template.mjs` automatiza o grosso; este guia cobre o que precisa de mão/decisão.

## Pré-requisitos (ANTES de importar)

1. **n8n no ar** com API key (N8N_URL + N8N_TOKEN).
2. **6 credenciais** criadas (o importer cria; ver `manifest.required_credentials`):
   `postgres-loja`, `redis-loja`, `openai-loja`, `openai-inbound-loja`, `zapi-loja`, `nuvemshop-loja`.
3. **Schema Postgres** aplicado — tabelas `isaque_conversations`, `isaque_handoffs`, `isaque_messages`,
   `isaque_tool_calls`, `faq`, `app_config`, e a memória `n8n_chat_histories_{{CLIENT}}`.
   ⚠️ **O DDL não está nos JSONs** — exportar o schema à parte do Postgres de origem.
4. **Dependência externa**: importar `[Correios] Get Token` ANTES (o `Calcular Frete` chama ele).
   Não faz parte do set Isaque — exportar+sanitizar à parte.

## Config por-tenant (substituir os `{{PLACEHOLDERS}}`)

Coletados no onboarding e injetados pelo importer. Críticos (`required: true` no manifest):

| Placeholder | O que é |
|---|---|
| `{{ZAPI_INSTANCE_ID}}` `{{ZAPI_TOKEN}}` `{{ZAPI_CLIENT_TOKEN}}` | credenciais da instância Z-API do cliente (hardcoded em URLs/Code — por isso viram config, não só credencial) |
| `{{NUVEMSHOP_STORE_ID}}` | ID da conta Nuvemshop (em `tiendanube.com/v1/<id>`) |
| `{{CLIENT}}` `{{CLIENT_CHAT_TABLE}}` `{{WEBHOOK_PATH}}` | slug do cliente, tabela de memória, path do webhook |
| `{{TENANT_PHONE}}` `{{STORE_ADDRESS}}` `{{STORE_CEP}}` `{{STORE_LAT}}` `{{STORE_LNG}}` `{{STORE_HOURS}}` `{{STORE_EMAIL}}` | dados da loja (contato, localização p/ send-location, frete, horário) |

## Ordem de import (deps → entrypoint)

Ver `manifest.install_order` (já topologicamente ordenado): Z-API Helper + tools primeiro →
Orchestrator → Formatter/Handoff → **Inbound por último** (entrypoint). O importer faz **ID-remap**:
resolve `{{CRED:slug}}` → id da credencial criada, e `{{WF:slug}}` → id do workflow importado.

> Refs `[TEST]` foram neutralizadas como `{{WF:_test_inert}}` — o importer **ignora** esses nós-rota
> (eram caminhos de teste do build original; não existem num install limpo).

## Pós-install (mão do @n8n-ops)

1. **Webhook Z-API**: apontar o dashboard da instância para `{{N8N_INSTANCE_URL}}/webhook/{{WEBHOOK_PATH}}`.
2. **Tags WhatsApp Business**: recriar Suporte / Em Atendimento / Aguardando (IDs hardcoded quebram em conta nova).
3. **Error Handler**: anexar `[Isaque] Error Handler` como `settings.errorWorkflow` nos fluxos ativados.

## Smoke test (E2E REAL — SDK/pin não conta)

- `send-text` → Z-API retorna 200
- inbound roundtrip → webhook → orchestrator responde no WhatsApp
- handoff gate → `isaque_conversations.status` bloqueia o bot sobre atendimento humano

✅ **Status (2026-06-17):** import **VALIDADO E2E** contra n8n real provisionado — 6 credenciais +
18 workflows + ID-remap 2-pass, 0 erro. Falta só o smoke **funcional** (com chaves reais Z-API/OpenAI/
Nuvemshop do cliente) + os passos de pós-install acima (webhook/tags/errorWorkflow).
