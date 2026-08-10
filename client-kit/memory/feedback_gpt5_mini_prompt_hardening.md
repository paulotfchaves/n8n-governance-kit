---
name: gpt5-mini-prompt-hardening
description: 4 hardening rules that pushed gpt-5-mini from 5/8 to 5/5 runs of 8/8 in n8n LangChain agent A/B test. The query-construction rule was the critical unlock.
metadata: 
  node_type: memory
  type: feedback
  originSessionId: b8de75ac-5e2f-47b7-8742-b4b9e0b77fe0
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

When migrating an n8n LangChain agent from `gpt-5` to `gpt-5-mini` for speed (3x latency reduction observed), tool-calling reliability drops from 8/8 to 5/8 unless you patch the system prompt with these 4 sections:

## 1. Ordinal recall (the biggest gpt-5-mini hedging mode)

gpt-5-mini refuses to map "do 4", "o primeiro", "esse" to items from prior turns even when memory contains them — it asks for clarification. Force it:

```
When the customer says a number/pronoun, IMMEDIATELY look in the history
for the LAST numbered list YOU sent. Map number → item.
NEVER reply "I don't have a list" if you ALREADY sent one — your
memory contains that list.
```

Include CORRECT and WRONG examples with literal text.

## 2. Direct handoff when reason was already given

The standard 2-turn handoff flow ("Antes disso, posso resolver mais alguma coisa?") backfires when the customer already gave the reason in the same turn. gpt-5-mini follows the 2-turn rule too rigidly. Add:

```
If the customer ALREADY indicated the reason IN THE SAME TURN (complaint, exchange,
return, order issue), call handoff_human IMMEDIATELY
with the corresponding reason. DO NOT ask 'can I help with anything else'.
```

Plus a mapping table from words → `reason` enum values.

## 3. Tool BEFORE promise

gpt-5-mini often says "Vou te conectar/enviar..." without calling the tool. Add:

```
You CANNOT tell the customer you will do something WITHOUT having called
the corresponding tool IN THE SAME TURN. Either call+tell, or don't promise.
```

## 4. Query construction for search tools (THE critical unlock)

**Without this, 100% failure on turn 2 → cascade.** gpt-5-mini includes everything the customer said in the query verbatim — including variant terms (A2, M, P), filler words ("de", "para"), and hyphens. When the backing API indexes only by product name (not variants), the query returns `data: []`, and gpt-5-mini does NOT retry with a shorter query — it just tells the customer "não encontrei".

The fix:

```
For nuvemshop_search_products:
1. Use 1-3 keywords MAX: type + modality + color. Nothing else.
2. NEVER include sizes (A2, M, P, numbers) — they are variants.
3. NEVER include filler words (de, para, com).
4. NEVER include hyphens: "jiu-jitsu" → "jiu jitsu".
5. If the first call returns data: [], IMMEDIATELY IN THE SAME TURN
   call again with an EVEN SHORTER query. DO NOT ask the customer for info
   between the two calls.
```

Include 4-5 CORRECT examples: `"Quero kimono A2 de jiu jitsu" → query="kimono jiu jitsu"`.

## Validated result (2026-05-25)

| Stage | Runs 8/8 | Total tool calls | Latency/turn avg |
|---|---|---|---|
| gpt-5 baseline | 1/1 | 8/8 | 35s |
| gpt-5-mini (original prompt) | 0/1 | 5/8 | 14s |
| gpt-5-mini + 4 hardening rules | **5/5** | **40/40** | **22s** |

gpt-5-mini is 37% faster than gpt-5 at the same reliability, ONLY if these 4 rules are in the prompt.

## Prompt size note

Final hardened prompt: ~17KB — above the 6-12KB "sweet spot" from [[reference-n8n-agent-prompt-tool-centric]]. Worked anyway because the additions are concrete + tool-name-centric + paired with CORRECT/WRONG examples. Sweet spot rule applies to philosophical content, not concrete behavioral rules.

## How to apply

For any new n8n LangChain agent with `gpt-5-mini`/`gpt-4o-mini`/`haiku`:
1. Start with the production gpt-5 prompt.
2. Add the 4 sections above ANYWHERE in the prompt (order doesn't matter, but I put them at the end so they read as the "final word").
3. Run the harness with 5+ runs to confirm 8/8 reliability before swapping in production.

Related: [[reference-n8n-agent-prompt-tool-centric]], [[reference-n8n-known-pitfalls-isaque-v2]] (pitfall #5 about query specificity).
