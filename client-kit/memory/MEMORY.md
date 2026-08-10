# n8n-ops — Operational Lessons Learned (sanitized)

Index of operational memories for the n8n-ops squad. Each entry is a lesson validated in production, with tenant data replaced by placeholders. Load the corresponding file when its topic is relevant to the current task.

## Golden Rules (non-negotiable)

- [Always delegate push/PR to @devops](feedback_always_handoff_to_devops_for_push.md) — never run `git push` / `gh pr create` / `gh pr merge` directly, even if explicitly requested; do a local commit + formal handoff to @devops.
- [Only @n8n-ops touches n8n](feedback_n8n_ops_exclusive_ownership.md) — @n8n-ops is the sole executor/quality_gate for any story that touches n8n workflows, credentials, tags, or executions; @dev and @architect are never valid roles for this.
- [n8n validation only counts if it's a real E2E test](feedback_n8n_real_e2e_validation_only.md) — `validate_workflow` and pinned `test_workflow` give false confidence (they only check syntax/topology); only end-to-end execution with a production payload catches the bugs that matter.
- [Human decisions always via AskUserQuestion](feedback_human_decisions_via_askuserquestion.md) — any choice that needs human input goes through the structured tool, with options explained by both technical AND practical impact; never close a gate in loose prose.
- [Kit operating model: use the commands, not ad-hoc](feedback_operating_model_kit.md) — change production via `/promover`, keys via `/credenciais`, new APIs via `/integrar-api`, infrastructure via `/infra`, and run `/configurar` before mutating. Without this, the agent recreates the exact risks the commands are designed to prevent.
- [Self-learning: every failure becomes a rule](learned/README.md) — after fixing a test/execution failure, run `/aprender`; before touching a flow that already failed, read `memory/learned/`. This is the anti-consecutive-error system.

## n8n design patterns (agent / tools / context)

- [Deterministic context passing > AI-based propagation](feedback_deterministic_over_ai_propagation.md) — recipient IDs and critical fields must come from the payload via `executeWorkflow` boundary, never filled by the LLM (`$fromAI`); the AI gets exact values wrong.
- [Resolver+marker pattern: where it works, where it loops](feedback_resolver_marker_pattern_limits.md) — resolver-only tool + `[[...]]` marker in the text + deterministic sender works for fire-and-forget; for tools with a side effect, requires a terminal result + rewrite (not append) of the rule in the prompt.
- [Prompt hardening for gpt-5-mini](feedback_gpt5_mini_prompt_hardening.md) — 4 rules (ordinal recall, direct handoff, tool-before-promise, query construction) pushed gpt-5-mini from 5/8 to 5/5 of 8/8; the query construction rule was the critical unlock.
- [Tool-name-centric prompt makes the agent call its tools](reference_n8n_agent_prompt_tool_centric.md) — when the LangChain Agent asks for info before calling tools, the fix is MANDATORY/NEVER rules citing each tool by its exact technical name, not a longer or more abstract prompt.
- [toolWorkflow with multiple params requires an explicit schema](reference_n8n_toolworkflow_multiparam_schema.md) — 2+ `$fromAI` fields without `workflowInputs.schema` cause gpt-5-mini to serialize everything into a single `{input:blob}`, nullifying the entire mapping (including `$node` fields); declare the schema.

## n8n pitfalls and techniques

- [Known n8n build pitfalls (Isaque v2 lessons)](reference_n8n_known_pitfalls_isaque_v2.md) — concrete pitfalls (queryReplacement CSV, paired-item, Redis overwrite, ON CONFLICT UNIQUE, gpt-5 temperature, guardrail block) to avoid before repeating the same patterns.
- [Inspect node I/O via n8n-native get_execution](reference_n8n_native_get_execution_node_data.md) — `mcp__n8n-native__get_execution` with `includeData:true` returns the full runData per node; the n8n-api variant does NOT return node data. Use `nodeNames` to scope the result.
- [PUT /workflows from the public API filters settings](reference_n8n_public_api_settings_filter.md) — the REST API rejects keys such as `binaryMode`/`availableInMCP` in `settings`; filter to the allowed set or get HTTP 400.
- [Never use Python f-strings for n8n expressions `={{ }}`](feedback_no_fstring_for_n8n_expressions.md) — f-strings collapse `{{` to `{`; n8n accepts the JSON but blows up at runtime with `Invalid URL`. Use string concatenation or escape with 4 braces.
- [Query the production DB via n8n credential](reference_query_prod_db_via_n8n_credential.md) — the `POSTGRES_IA_*` vars in `.env` are empty placeholders; the real connection is an n8n credential. Use Health Monitor aggregates, execution mining, or a temporary read-only export workflow.

## Project workflows and architecture

- [Human handoff gate design](project_isaque_handoff_gate_design.md) — bot stops responding via `isaque_conversations.status`; a 15-min cron reconciles tag→status (Z-API has no tag webhook). Live in production 2026-05-29.
- [Tool Health Monitor (3h)](project_isaque_health_monitor.md) — anomaly digest workflow every 3 hours over tool_calls/handoffs/messages/conversations, 2-agent design, saves reports always and sends WhatsApp alert only on anomaly.
- [Z-API secrets topology](reference_zapi_secret_topology.md) — where the 3 Z-API secrets per instance live (credential + hardcoded URL + inline header) and what to swap to perform an instance cutover; scan the full workflow object (incl. pinData).
- [V1→V2 replay workflow](reference_v2_replay_workflow.md) — how to extract V1 scenarios from chat history, build fixtures, replay with phone substitution and outbound polling, before cutting over the Z-API webhook from v1→v2.

## Learned lessons (auto)

Specific n8n scars for this user, recorded via `/aprender` (see `learned/README.md`). The agent reads this section + the `learned/` folder before touching a flow that previously failed — this is the anti-consecutive-error system.

<!-- /aprender adiciona aqui: - [<descrição>](learned/<UTC>-<slug>.md) — <como evitar> -->
