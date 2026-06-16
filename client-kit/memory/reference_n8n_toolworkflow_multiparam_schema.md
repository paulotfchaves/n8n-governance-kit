---
name: reference-n8n-toolworkflow-multiparam-schema
description: "Multi-param n8n toolWorkflow needs an explicit workflowInputs.schema or gpt-5-mini serializes all args into a single {input:blob}, which nulls the ENTIRE mapping (even $node fields). Reach for this when an agent tool sub-workflow receives null inputs."
metadata: 
  node_type: memory
  type: reference
  originSessionId: 3d0dab14-b353-49ff-84bc-95299663c4da
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# n8n langchain toolWorkflow: multi-param tools MUST declare an explicit input schema

Observed building Isaque V2 deterministic image sender (2026-06-01).

- A `@n8n/n8n-nodes-langchain.toolWorkflow` node with **one** `$fromAI` field works fine: gpt-5-mini passes `{input:"value"}` and n8n maps it. So `nuvemshop_search_products` (only `query` via `$fromAI`) always works.
- With **two or more** `$fromAI` fields and NO `workflowInputs.schema`, gpt-5-mini serializes everything into `{input:'{"a":1,"b":2}'}` (a JSON string under `input`). n8n then fails to map → the sub-workflow's `executeWorkflowTrigger` receives **null for every declared field**, INCLUDING the deterministic `$node` ones (e.g. `whatsapp_id = $('Orchestrator Trigger').first().json.whatsapp_id`). The bad `input` blob breaks evaluation of the whole `workflowInputs.value` object, not just the `$fromAI` ones.
- Fix: add an explicit `workflowInputs.schema` array listing the `$fromAI` fields (copy the shape from a working multi-param tool like `comparar_produtos`):
  ```
  schema:[{id:"product_id",displayName:"product_id",required:true,type:"string",display:true,canBeUsedToMatch:true,removed:false,defaultMatch:false}, ...]
  attemptToConvertTypes:false
  ```
  With the schema present the LLM passes named args → mapping succeeds → both `$fromAI` and `$node` fields resolve.

Deterministic image-by-ID design that came out of this: agent passes ONLY `product_id` (the `id` it already has from `nuvemshop_search_products`) + `caption`; resolver does `GET tiendanube /products/{id}` → `images[0].src` (normalize .webp→.jpg) → Z-API `/send-image` with phone from payload. No agent-supplied URL, no `[[IMG:]]` marker → kills the wrong-photo hallucination. Validated E2E on test number {{TENANT_PHONE}} (DK Preto, Yuri Azul, Kids Branco, 2-photos-one-turn, faixa, ambiguity→ask, found=false→graceful) then PROMOTED to PROD 2026-06-01: PROD orchestrator `{{WORKFLOW_ID}}` `send_product_image` → resolver `{{WORKFLOW_ID}}` (renamed `[Isaque] V2 Tool Send Product Image (By ID)`), smoke-tested via 5511955550000. The old buggy name-lookup resolver `{{WORKFLOW_ID}}` (`[TEST] ... Resolve Only`) is now ORPHANED — no longer referenced by TEST or PROD; safe to archive. NOTE: PROD A/B orchestrator `{{WORKFLOW_ID}}` (Orchestrator B) was NOT touched — check it if A/B routing is live.

Related: [[feedback-deterministic-over-ai-propagation]], [[feedback-resolver-marker-pattern-limits]], [[reference-n8n-known-pitfalls-isaque-v2]].
