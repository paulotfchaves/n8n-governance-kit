---
name: reference-n8n-agent-prompt-tool-centric
description: "How to write a system prompt that actually makes a LangChain AI Agent call its tools (vs asking qualifying questions first). Tool-name-centric MANDATORY/NEVER pattern, validated 2026-05-22 on Isaque V2 gpt-5."
metadata: 
  node_type: memory
  type: reference
  originSessionId: 386d0edb-7e4e-4f62-be95-537419d5fb1b
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# n8n AI Agent system prompt — tool-name-centric pattern

When a LangChain AI Agent (e.g. `@n8n/n8n-nodes-langchain.agent`) consistently asks the customer for qualifying info BEFORE calling its tools, the fix is **not** to make the prompt longer or more philosophical. Long prompts with abstract "GATE 1, GATE 2..." instructions get ignored by gpt-5.

The fix is **tool-name-centric MANDATORY/NEVER rules**:

```
**MANDATORY:**
1. SEMPRE chame `nuvemshop_search_products` ANTES de fazer qualquer pergunta de qualificação quando o cliente mencionar produto, modelo, cor, tamanho...
2. SEMPRE chame `faq_lookup` ANTES de responder qualquer pergunta sobre horário, endereço, formas de pagamento...
...
**NEVER:**
1. NUNCA invente fato sobre produto, preço, estoque...
2. NUNCA peça informação que pode ser inferida ou buscada com tool antes de tentar a tool. Pedido de "manda 3 opções de kimono branco" → chame `nuvemshop_search_products(query="kimono branco")` IMEDIATAMENTE.
...
```

## What worked

- **Cite the tool by its exact technical identifier** (`nuvemshop_search_products`, not "search tool" or "the search").
- **MANDATORY/NEVER**, no soft modal verbs ("you should", "you could").
- **Concrete trigger phrases** in the rule: "quando o cliente mencionar produto, modelo, cor, tamanho, modalidade, faixa, estoque, 'tem', 'manda opções', 'quero ver', 'quero comparar', 'modelos diferentes'". Don't leave the agent to interpret intent — list the words.
- **Output Format section** with literal templates the agent should copy: "Quando `nuvemshop_search_products` retornar vazio, responda EXATAMENTE: 'Busquei aqui e não encontrei [produto] no nosso catálogo agora.\n\nQuer que eu te mostre alternativas em outra cor/modalidade?'"
- **Few-shot exemplos** of correct flow at the bottom.

## What did NOT work

- Long philosophical sections (9 sections, "Hierarquia Sagrada de Decisão", "Vetos Absolutos", "Auto-checklist antes de mandar"). 16KB prompt. gpt-5 still asked qualifying questions instead of calling tools.
- Sections like "GATE 1, GATE 2, GATE 3" — agent doesn't follow numbered abstract gates.
- "REGRA DE OURO" or similar named meta-rules — no effect.
- Generic "use tools when needed" — agent over-interprets "when needed".

## Size sweet spot

6KB seems to work. 16KB+ gets ignored or diluted. Keep it tight, every line earns its place.

## Pattern source

User showed example from another project (2026-05-22):
> "well these problems usually gets solved by system prompt tweaking. try simplifying system prompt:"
> Document Q&A agent prompt with `**MANDATORY**` + `**NEVER**` + tool names in quotes.

Same pattern adapted to Isaque V2 PT-BR resolved 3/3 tool-first violations that the 16KB Pedro Valério prompt had failed to fix.

## CRITICAL REALIZATION — 2026-05-22 (memoryPostgresChat is essential)

**The single biggest fix wasn't prompt engineering — it was adding `@n8n/n8n-nodes-langchain.memoryPostgresChat` as a subnode of the AI Agent.**

Symptoms that point to missing chat memory (and that NO amount of prompt tweaking can fully fix):
- Agent re-greets ("Boa tarde! Sou o Isaque...") on every turn instead of treating the conversation as continuous
- Agent can't resolve ordinal references like "the second one", "gostei do primeiro" — it has no idea what list it just showed
- Agent asks the same qualifying question twice (modality, size) because it doesn't remember what the customer already said
- Agent treats every turn as a fresh first contact

Without memory, the agent is stateless across HTTP request boundaries. The prompt can BEG it to "use the previous turn's context" but the model literally doesn't have it in the request.

**Configuration that works (V2 Isaque):**

```json
{
  "name": "Postgres Chat Memory",
  "type": "@n8n/n8n-nodes-langchain.memoryPostgresChat",
  "typeVersion": 1.4,
  "parameters": {
    "sessionIdType": "customKey",
    "sessionKey": "={{ $('Orchestrator Trigger').first().json.whatsapp_id }}",
    "tableName": "isaque_v2_chat_memory",
    "contextWindowLength": 25
  },
  "credentials": {"postgres": {...}}
}
```

Connect via `ai_memory` to the agent node. The table schema is LangChain-standard:
```sql
CREATE TABLE isaque_v2_chat_memory (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  message JSONB NOT NULL
);
CREATE INDEX idx_..._session_id ON isaque_v2_chat_memory(session_id);
```

**`sessionKey` syntax gotcha:** `$node["Trigger Name"].json.field` does NOT work inside memory subnodes (throws "connect Postgres Chat Memory to Trigger Name"). Use `$('Trigger Name').first().json.field` instead — same as V1 production workflow.

**Result of adding memory:**
- Before memory (prompt v5, no memory): 11/12 turns, persistent issues with ordinal recall + redundant greetings
- After memory (same prompt v5, contextWindowLength=25): **12/12 turns, zero ordinal issues, zero re-greetings, agent maintains product context across 6+ turns**

Don't waste cycles trying to fix memory-related issues via prompt. Add the subnode first.

## Iteration update — 2026-05-22 (v5 of Isaque prompt)

After applying the tool-name-centric pattern (v4), two follow-up problems remained:

1. **Query corruption when overusing `$fromAI`**: when EVERY field of a toolWorkflow input was `$fromAI` (including infrastructure fields like `conversation_id`, `message_id`, `tool_call_id`), gpt-5 sometimes packs ALL of them into a single string in the first field. Example: query came as `"query=kimono jiu-jitsu | conversation_id=abc | message_id=def | tool_call_id=xyz"`. The Nuvemshop API then searches for that whole string and returns 0.
   **Fix**: keep `$fromAI` ONLY on fields the LLM actually needs to fill (search query, customer_message, reason, image_url, caption, address_data). Infrastructure fields (conv_id, msg_id, tool_call_id) go back to static `$node[...]` even though they end up null in the sub-workflow (pitfall #5) — the tools have skip-on-invalid-uuid guards so it doesn't matter for logging-only paths.

2. **gpt-5 makes queries too specific and fails the search**: cliente "kimono de jiu-jitsu adulto branco" → agent calls `nuvemshop_search_products(query="kimono jiu-jitsu adulto branco")` with hyphen → Nuvemshop API returns 0 (the catalog indexes as "jiu jitsu" no hyphen). Same for "comprar com 3 palavras".
   **Fix**: add a section to the prompt specifically about how to build the query for `nuvemshop_search_products`:
   - 1 to 3 keywords, direct and short
   - NEVER include hyphens
   - NEVER include filler words ("de", "para", "com")
   - If first search returns empty, refine with an EVEN SHORTER query
   - Concrete examples: "Quero ver kimono de jiu-jitsu adulto branco" → query="kimono jiu jitsu branco"

After v5, 11/12 turns of the multi-turn conversation passed, including the three that had been failing for catalog-empty reasons. Remaining sub-optimal: ordinal recall ("the second one" → agent doesn't always map to the list it just showed), and slight tendency to re-greet on every turn.

## Related

- [[reference-n8n-known-pitfalls-isaque-v2]] (pitfall #5: toolWorkflow static fields not propagating — orthogonal issue, fixed via `$fromAI` only where needed + DB lookup fallback for handoff workflow)
- [[reference-v2-replay-workflow]] (how to validate multi-turn behavior after prompt changes)
