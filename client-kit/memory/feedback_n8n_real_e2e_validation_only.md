---
name: feedback-n8n-real-e2e-validation-only
description: "GOLDEN RULE — n8n SDK validation and pinned test_workflow give false confidence. Only real end-to-end execution with production payloads catches the bugs that matter. Document and surface this honestly before claiming \"tests passed.\""
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 28a3807a-dca5-44c5-b975-65cee9e5bfa8
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

**GOLDEN RULE (user-declared, save permanently):** For n8n workflow projects, `mcp__n8n-native__validate_workflow` and `mcp__n8n-native__test_workflow` (with pinned credentialed nodes) **do not validate production behavior**. They only check SDK syntax and node-graph topology. Real bugs surface only via end-to-end execution with production-like payloads against real APIs/DBs.

**Why:** During the Isaque v2 project (2026-05-21), I claimed "QA PASS, fixtures validated, V2 PRODUCTION READY" after `validate_workflow` succeeded on 10 workflows and one `test_workflow` ran clean. User insisted on real E2E with actual Z-API webhook payload from their own number (+{{TENANT_PHONE}}). That single real test exposed **11 different bugs** that the pinned tests had hidden — schema in wrong DB, missing UNIQUE constraint, queryReplacement CSV split on commas in user text, gpt-5 model rejecting `temperature`, Redis node overwriting items, paired-item access with fan-out, AI Agent toolWorkflow not propagating static fields, broken connections from batch refactor, FAQ search direction wrong, Return Tool Output errors when shape branch didn't execute, agent asking for CPF triggering guardrail block. ALL of these passed every SDK validation. User reaction was sharp ("Quero teste que funcione de fato"), and rightly so.

**How to apply:**
- Never claim "QA PASS" or "production ready" on n8n workflows based purely on `validate_workflow` + pinned `test_workflow`. Those validate SYNTAX and FLOW, not REAL BEHAVIOR.
- When the user asks "did all tests pass?", be brutally honest about what was actually tested: list pinned vs unpinned nodes, list which credentials/APIs were exercised in real calls vs simulated.
- For any n8n project that mutates external systems (DB inserts, Z-API sends, Nuvemshop calls, OpenAI agent runs), the smallest acceptable validation is: POST a real production-format payload to the live webhook, observe the FULL execution chain (parent + sub-executions), and verify the side effects (DB rows, customer-receiving messages).
- Save real-payload fixtures in `tests/<feature>/fixtures/<scenario>.json` for re-running. But the fixtures only become real tests when actually POSTed to live endpoints, not when prepared as pin data.
- Build the workflow KNOWING that pinned tests will not catch: paired-item issues, schema/DB mismatches, model param compatibility (gpt-5 + temperature), credential propagation through toolWorkflow, queryReplacement CSV parsing, AI Agent prompt-driven content blocks, connection rewires lost during batch updates.

Related: [[feedback-n8n-ops-exclusive-ownership]] (Rule #1), [[feedback-human-decisions-via-askuserquestion]] (Rule #2).
