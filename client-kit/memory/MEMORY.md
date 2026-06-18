# n8n-ops — Regras Operacionais Aprendidas (sanitizadas)

Índice das memórias operacionais do squad n8n-ops. Cada entrada é uma lição validada em produção, com dados de tenant já substituídos por placeholders. Carregue o arquivo correspondente quando o gancho for relevante para a tarefa atual.

## Golden Rules (regras inegociáveis)

- [Sempre delegar push/PR para @devops](feedback_always_handoff_to_devops_for_push.md) — nunca executar `git push` / `gh pr create` / `gh pr merge` diretamente, mesmo a pedido explícito; commit local + handoff formal para @devops.
- [Só @n8n-ops toca n8n](feedback_n8n_ops_exclusive_ownership.md) — @n8n-ops é o único executor/quality_gate para qualquer story que mexa em workflows, credenciais, tags ou execuções n8n; @dev e @architect nunca são papéis válidos.
- [Validação n8n só conta se for E2E real](feedback_n8n_real_e2e_validation_only.md) — `validate_workflow` e `test_workflow` pinado dão falsa confiança (só checam sintaxe/topologia); só execução end-to-end com payload de produção pega os bugs que importam.
- [Decisões humanas sempre via AskUserQuestion](feedback_human_decisions_via_askuserquestion.md) — toda escolha que precisa de input humano vai pelo tool estruturado, com opções explicadas por impacto técnico E prático; nunca fechar um gate em prosa solta.
- [Operating model do kit: use os comandos, não ad-hoc](feedback_operating_model_kit.md) — mudar produção via `/promover`, chave via `/credenciais`, API nova via `/integrar-api`, infra via `/infra`, e `/configurar` antes de mutar. Sem isso, a Nova recria os riscos que os comandos previnem.
- [Auto-aprendizado: toda falha vira regra](learned/README.md) — após consertar uma falha de teste/execução, rode `/aprender`; antes de mexer num fluxo que já falhou, leia `memory/learned/`. É o anti-erro-consecutivo.

## Padrões de design n8n (agent / tools / contexto)

- [Passagem de contexto determinística > propagação via IA](feedback_deterministic_over_ai_propagation.md) — IDs de destinatário e campos críticos devem vir do payload via boundary `executeWorkflow`, nunca preenchidos pelo LLM (`$fromAI`); a IA erra valores exatos.
- [Padrão resolver+marker: onde funciona, onde faz loop](feedback_resolver_marker_pattern_limits.md) — tool resolver-only + marker `[[...]]` no texto + sender determinístico funciona para fire-and-forget; para tools com side-effect precisa de resultado terminal + reescrita (não append) da regra no prompt.
- [Hardening de prompt para gpt-5-mini](feedback_gpt5_mini_prompt_hardening.md) — 4 regras (recall ordinal, handoff direto, tool-before-promise, construção de query) levaram gpt-5-mini de 5/8 para 5/5 de 8/8; a regra de construção de query foi o destravamento crítico.
- [Prompt tool-name-centric faz o agent chamar a tool](reference_n8n_agent_prompt_tool_centric.md) — quando o LangChain Agent pede info antes de chamar tools, a correção é regras MANDATORY/NEVER citando cada tool pelo nome técnico exato, não prompt mais longo/abstrato.
- [toolWorkflow multi-param exige schema explícito](reference_n8n_toolworkflow_multiparam_schema.md) — 2+ campos `$fromAI` sem `workflowInputs.schema` fazem gpt-5-mini serializar tudo num `{input:blob}`, anulando o mapeamento inteiro (até campos `$node`); declare o schema.

## Pitfalls e técnicas de n8n

- [Pitfalls conhecidos do build n8n (lições Isaque v2)](reference_n8n_known_pitfalls_isaque_v2.md) — pitfalls concretos (queryReplacement CSV, paired-item, Redis overwrite, ON CONFLICT UNIQUE, gpt-5 temperature, guardrail block) para evitar antes de repetir os mesmos padrões.
- [Inspecionar I/O de nós via n8n-native get_execution](reference_n8n_native_get_execution_node_data.md) — `mcp__n8n-native__get_execution` com `includeData:true` retorna o runData completo por nó; a variante n8n-api NÃO retorna node data. Use `nodeNames` para escopar.
- [PUT /workflows da API pública filtra settings](reference_n8n_public_api_settings_filter.md) — a REST API rejeita chaves como `binaryMode`/`availableInMCP` no `settings`; filtre para o conjunto permitido ou recebe HTTP 400.
- [Nunca usar f-string Python para expressões n8n `={{ }}`](feedback_no_fstring_for_n8n_expressions.md) — f-string colapsa `{{` em `{`; o n8n aceita o JSON mas explode na runtime com `Invalid URL`. Use concatenação ou escape com 4 chaves.
- [Consultar o DB de produção via credencial n8n](reference_query_prod_db_via_n8n_credential.md) — as vars `POSTGRES_IA_*` no `.env` são placeholders vazios; a conexão real é uma credencial n8n. Use agregados do Health Monitor, mineração de execuções, ou um workflow de export read-only temporário.

## Workflows e arquitetura do projeto

- [Design do gate de handoff humano](project_isaque_handoff_gate_design.md) — bot para de falar sobre o humano via `isaque_conversations.status`; cron de 15min reconcilia tag→status (Z-API não tem webhook de tag). Vivo em prod 2026-05-29.
- [Tool Health Monitor (3h)](project_isaque_health_monitor.md) — workflow de digest de anomalias a cada 3h sobre tool_calls/handoffs/messages/conversations, com design de 2 agentes, salva relatórios sempre e alerta via WhatsApp só em anomalia.
- [Topologia dos secrets Z-API](reference_zapi_secret_topology.md) — onde vivem os 3 secrets Z-API por instância (credencial + URL hardcode + header inline) e o que trocar para fazer cutover de instância; varra o objeto inteiro do workflow (incl. pinData).
- [Workflow de replay V1→V2](reference_v2_replay_workflow.md) — como extrair cenários V1 do histórico de chat, montar fixtures, replay com substituição de telefone e poll de outbound, antes de cutover do webhook Z-API v1→v2.

## Aprendizados (auto)

Cicatrizes específicas do n8n DESTE usuário, registradas via `/aprender` (ver `learned/README.md`). A Nova lê esta seção + a pasta `learned/` antes de mexer num fluxo que já falhou — é o anti-erro-consecutivo.

<!-- /aprender adiciona aqui: - [<descrição>](learned/<UTC>-<slug>.md) — <como evitar> -->
