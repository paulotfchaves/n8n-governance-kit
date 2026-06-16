# Sanitization Report — n8n-ops-kit

**Data:** 2026-06-16
**Escopo:** `client-kit/memory/` + `client-kit/knowledge/` + control-plane (`config.yaml`, `agents/n8n-ops.md`, `n8n-governance.md`)

## Resumo

- **Total de arquivos:** 40
- **Clean** (nenhuma substituição necessária ou já limpo): 33
- **Fixed** (vazamentos encontrados e substituídos por placeholders): 7
- **Dirty** (residual > 0 — BLOQUEIA handoff): 0
- **Total de substituições aplicadas:** 181

> **Veredito global: HANDOFF LIBERADO.** Nenhum arquivo com residual > 0. Todos os vazamentos detectados (PII, telefones de tenant, resource IDs, nomes de cliente, instance URLs) foram substituídos por placeholders `{{...}}`. Contexto técnico preservado verbatim.

## Tabela por arquivo

| Arquivo | Veredito | Residual | Tipos de substituição |
|---------|----------|----------|------------------------|
| `feedback_always_handoff_to_devops_for_push.md` | clean | 0 | CLIENT×2 |
| `feedback_deterministic_over_ai_propagation.md` | clean | 0 | — |
| `feedback_gpt5_mini_prompt_hardening.md` | clean | 0 | — |
| `feedback_human_decisions_via_askuserquestion.md` | clean | 0 | — |
| `feedback_n8n_ops_exclusive_ownership.md` | clean | 0 | — |
| `feedback_n8n_real_e2e_validation_only.md` | clean | 0 | TENANT_PHONE×1 |
| `feedback_no_fstring_for_n8n_expressions.md` | clean | 0 | — |
| `feedback_resolver_marker_pattern_limits.md` | clean | 0 | EXECUTION_ID×1 |
| `project_isaque_handoff_gate_design.md` | clean | 0 | CLIENT×1, WORKFLOW_ID×12 |
| `project_isaque_health_monitor.md` | clean | 0 | TENANT_PHONE×1, WORKFLOW_ID×7, CREDENTIAL_ID×3 |
| `reference_n8n_agent_prompt_tool_centric.md` | clean | 0 | — |
| `reference_n8n_known_pitfalls_isaque_v2.md` | clean | 0 | client×2 |
| `reference_n8n_native_get_execution_node_data.md` | clean | 0 | — |
| `reference_n8n_public_api_settings_filter.md` | clean | 0 | — |
| `reference_n8n_toolworkflow_multiparam_schema.md` | clean | 0 | TENANT_PHONE×1, WORKFLOW_ID×4 |
| `reference_query_prod_db_via_n8n_credential.md` | clean | 0 | CREDENTIAL_ID×2, WORKFLOW_ID×2, REDACTED×1 |
| `reference_v2_replay_workflow.md` | fixed | 0 | CLIENT×3, CLIENT_CHAT_TABLE×2, CREDENTIAL_ID×1, WORKFLOW_ID×1, TENANT_PHONE×1 |
| `reference_zapi_secret_topology.md` | clean | 0 | TENANT_PHONE×1, REDACTED×2, CREDENTIAL_ID×4, WORKFLOW_ID×24, CLIENT×1 |
| `INDEX.md` | clean | 0 | CLIENT×12 |
| `apis/INDEX.yaml` | clean | 0 | — |
| `apis/correios.yaml` | fixed | 0 | CLIENT×2 |
| `apis/nuvemshop.yaml` | fixed | 0 | CLIENT×10 |
| `apis/openai.yaml` | clean | 0 | CLIENT×5 |
| `apis/z-api.yaml` | clean | 0 | CREDENTIAL_ID×1, CLIENT×8 |
| `meta/how-to-update.md` | clean | 0 | — |
| `meta/setup-in-new-codebase.md` | clean | 0 | — |
| `meta/triggers.yaml` | clean | 0 | — |
| `patterns/INDEX.yaml` | clean | 0 | — |
| `patterns/ai-agent-prompts.yaml` | clean | 0 | CLIENT×11 |
| `patterns/conversational-ux.yaml` | clean | 0 | CLIENT×8 |
| `patterns/hallucination-prevention.yaml` | fixed | 0 | CLIENT×7 |
| `patterns/memory-systems.yaml` | fixed | 0 | CLIENT×6, TENANT_PHONE×2 |
| `patterns/tool-design.yaml` | fixed | 0 | — |
| `pitfalls/INDEX.yaml` | clean | 0 | — |
| `pitfalls/n8n-isaque-v2.yaml` | fixed | 0 | CLIENT×2, TENANT_PHONE×1, REDACTED×1 |
| `platforms/INDEX.yaml` | clean | 0 | — |
| `platforms/n8n.yaml` | clean | 0 | TENANT_PHONE×1, CLIENT×16 |
| `n8n-governance.md` | clean | 0 | N8N_INSTANCE_URL×1, CLIENT×1 |
| `config.yaml` | clean | 0 | N8N_INSTANCE_URL×1 |
| `agents/n8n-ops.md` | clean | 0 | N8N_INSTANCE_URL×5 |

## ATENÇÃO — arquivos que bloqueiam o handoff

Nenhum arquivo com veredito `dirty` (residual > 0). **Nada bloqueia o handoff.**

Observação: 7 arquivos tiveram veredito `fixed` — vazamentos foram detectados durante a varredura mas todos foram resolvidos (residual = 0). Esses arquivos estão seguros para o kit; o veredito `fixed` apenas registra que houve correção ativa (vs `clean`, que não exigiu nenhuma).

## Legenda de placeholders

| Placeholder | Substitui |
|-------------|-----------|
| `{{CLIENT}}` | nome/codebase do cliente original |
| `{{TENANT_PHONE}}` | número de WhatsApp do tenant |
| `{{WORKFLOW_ID}}` | IDs de workflow n8n |
| `{{CREDENTIAL_ID}}` | IDs de credencial n8n |
| `{{EXECUTION_ID}}` | IDs de execução n8n |
| `{{N8N_INSTANCE_URL}}` | URL da instância n8n de produção |
| `{{CLIENT_CHAT_TABLE}}` | nome de tabela de histórico de chat do tenant |
| `{{REDACTED}}` | valores sensíveis sem placeholder dedicado (session IDs, instance hashes) |
| `{{NUVEMSHOP_STORE_ID}}` / `{{TENANT_CONTACT}}` | store ID / nome de contato do tenant (pitfalls) |

---
*Relatório gerado pelo passo de síntese da sanitização. Inputs: resultados por-arquivo do passo de varredura.*
