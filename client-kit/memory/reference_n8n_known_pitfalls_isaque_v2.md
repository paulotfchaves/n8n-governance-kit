---
name: reference-n8n-known-pitfalls-isaque-v2
description: Concrete n8n pitfalls discovered during Isaque v2 build (2026-05-21). Reach for this BEFORE writing the same patterns in another n8n project — these are pre-mortem items.
metadata: 
  node_type: memory
  type: reference
  originSessionId: 28a3807a-dca5-44c5-b975-65cee9e5bfa8
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

# n8n known pitfalls (Isaque v2 lessons, 2026-05-21)

## 1. Postgres `queryReplacement` is comma-split CSV

`n8n-nodes-base.postgres` with `operation: executeQuery` and `queryReplacement` parses the value as CSV. If ANY value contains a comma (user-supplied text, body, address strings, JSON), it splits into wrong parameters → `invalid input syntax`. **Workaround:** preceded by a Code node that builds a literal escaped SQL string (`replace(/'/g, "''")` for single quotes), then run query with `{{ $json.sql }}`. Same fix needed for every Postgres node that handles user/dynamic text.

## 2. `$node["X"]` access with fan-out throws paired-item errors

When a node fans out (1 trigger item → N items from a Postgres SELECT), downstream nodes that reference `$node["Trigger"].json.field` fail with `"Trigger" node has 1 item(s) but you're trying to access item N`. **Workaround:** use `$('Trigger').first().json` which always returns item 0 regardless of paired-item resolution. Apply globally to Set/Code nodes downstream of any node that may return multiple items.

## 3. `$node['X']?.json` does NOT work for conditional access

n8n's expression evaluator throws `ExpressionError: Node 'X' hasn't been executed` BEFORE the optional chaining can evaluate. The `?.` is JavaScript syntax but n8n's `$node[X]` is a getter that throws on missing execution data. **Workaround:** in Code nodes, wrap in `try/catch`:
```js
let result = null;
try { result = $('Shape Output OK').first().json; } catch(e) {}
try { if (!result) result = $('Shape Output Gap').first().json; } catch(e) {}
return { json: result || {} };
```

## 4. Redis `get` node REPLACES the input item

`n8n-nodes-base.redis` with `operation: get` outputs `{[propertyName]: value}` — it does NOT merge with input. Downstream nodes lose the upstream data (chunk_body, skipped flags, etc). **Workaround:** downstream conditions must use `$node["Upstream"].json.X` references, not `$json.X`. OR pre-store the needed input fields via a Set node that includes original fields.

## 5. AI Agent `toolWorkflow` doesn't reliably propagate static fields

When the AI Agent invokes a child workflow via `@n8n/n8n-nodes-langchain.toolWorkflow`, the `workflowInputs.value` field declares an object mapping. The `$fromAI("name", ...)` expressions DO get evaluated per-call. The static expressions like `={{ $node["Orchestrator Trigger"].json.conversation_id }}` evaluate to **null** in the sub-workflow's Tool Trigger context. **Workaround:** either pass IDs via `$fromAI` (instructing the agent to include them, hacky), OR design tools to be stateless (don't need conv_id), OR look up context via lookups (e.g. Redis `last_msg:{conv}` for the current conv state) inside the tool.

## 6. NEITHER `gpt-5` NOR `gpt-5-mini` accept `temperature` parameter (CORRECTED 2026-05-25)

Both gpt-5 AND gpt-5-mini reject `options.temperature`. Explicit values like 0.6, 0.4, 0.1 produce: `"Unsupported parameter: 'temperature' is not supported with this model"` → n8n surfaces HTTP 500. **Gotcha**: setting `temperature=1.0` may pass silently (matches default) but any other value fails. **Original 2026-05-21 note claiming gpt-5-mini accepts temperature was incorrect** — validated wrong on 2026-05-25 via direct API rejection across 10 calls at T=0.6 and T=0.4. Sole control knob for gpt-5 family is the system prompt itself.

## 7. Postgres `ON CONFLICT (col)` requires explicit UNIQUE constraint

The `whatsapp_id text NOT NULL` column with implicit unique behavior is NOT enough. Without an explicit `UNIQUE` constraint or `UNIQUE INDEX`, `ON CONFLICT (whatsapp_id)` fails with `there is no unique or exclusion constraint matching the ON CONFLICT specification`. Always declare `constraint X_uniq UNIQUE (col)` in the CREATE TABLE.

## 8. n8n self-hosted Postgres credential ≠ Supabase

If the project uses a Supabase credential AND a Postgres credential (e.g. `postgres-ia (easypanel)`), they may point to **different databases entirely**. Schema applied via `supabase db push` lands in Supabase, but n8n Postgres nodes write to the other DB. Always verify: which credential ID is each Postgres node using, and which physical database does that credential point to? Run a sanity SELECT before assuming.

## 9. Connection rewiring lost during batch refactor

When iteratively adding Code nodes via API/SDK (e.g. inserting "Build SQL" before "Log Tool Call"), if the workflow has IF/Switch nodes (multiple outputs), the simple `connections[prev_node] = [[{node: new}]]` overwrites BOTH outputs. The TRUE branch gets redirected, the FALSE branch loses its connection entirely. **Workaround:** when patching connections via API, always read the current connections, identify which OUTPUT INDEX is being modified (main[0] vs main[1]), preserve the other.

## 10. Guardrails `severity=block` truncates entire message

The formatter's guardrail pass with `severity=block` (e.g. "CPF") truncates the WHOLE outbound message when any chunk contains the term. The customer receives NOTHING. **Workarounds:**
- Better: agent system prompt explicitly forbids generating the term ("NUNCA peça CPF/cartão/senha")
- Cheaper: change severity to `substitute` with a neutral replacement
- Last resort: log skip + handoff to human (the current behavior)

## 11. AI Agent prompt-engineering for compliance

For a customer-service agent, the system prompt MUST explicitly enumerate:
- What NOT to ask (CPF, card numbers, passwords)
- Maximum response length (3 sentences for WhatsApp UX)
- Specific routing (which canal, phone, email)
- Fallback behaviors when tools return needs_human

Vague "don't ask sensitive data" doesn't work — the agent will paraphrase ("for security verification, please share...") and trigger guardrails.

## 12. toolWorkflow `$fromAI()` parameter name doesn't auto-map agent's `input` to schema field

**Issue:** When n8n AI Agent (v3) calls a toolWorkflow with a single argument, it sends `{input: "the value"}`. The toolWorkflow's `workflowInputs.value` mappings like `"product_name": "{{ $fromAI('product_name', ...) }}"` expect `$fromAI('product_name')` to read from the agent's call — but agent sent `input`, not `product_name`. Result: `$fromAI('product_name')` returns null, sub-workflow's `product_name` field is empty.

**Why search_products "works" with the same pattern:** subtle implementation detail — search has $fromAI("query", ...) AND n8n internal mapping treats `query` as a magic key that auto-receives the agent's `input` payload. Other names (product_name, image_url, etc.) don't get this magic.

**Workaround (tested 2026-05-22 on Isaque V2):** declare BOTH `input` and `query` as $fromAI in `workflowInputs.value`. gpt-5/agent will fill `query` (not `input`) consistently. Sub-workflow's Tool Trigger schema must also include both fields (or just `query`). Inside the sub-workflow, read from `$node['Tool Trigger'].json.query` as the primary, with `.input` as fallback.

```yaml
# In orchestrator's toolWorkflow node:
workflowInputs:
  value:
    input: "={{ $fromAI('input', 'description', 'string') }}"
    query: "={{ $fromAI('query', 'description', 'string') }}"   # this one actually gets filled
    conversation_id: "={{ $node['Orchestrator Trigger'].json.conversation_id }}"
    ...
```

This pitfall took ~10 iterations to discover. Always check `Tool Trigger` output to see which keys arrived populated vs null when debugging "agent called tool but args missing".

## 13. send_product_image: don't rely on agent passing the URL; internal lookup is more robust

The agent (gpt-5) won't reliably extract the long Nuvemshop CDN URL from a prior tool call's output. Better: have the tool accept ONLY the product NAME (string), and inside the sub-workflow query Nuvemshop API for the product with `q=name` and pick `images[0].src`. This pattern resolves both pitfall #12 (one $fromAI is more reliable) and makes the tool more forgiving (agent provides what it remembers easily — a name).

## 14. Z-API send-image with `.webp` URL — render reliability varies; normalize to `.jpg`

Z-API accepts `.webp` URLs and returns `statusCode: 200` with a messageId, but downstream WhatsApp clients may render the image inconsistently (some show as attachment instead of inline image, particularly older Android builds). Nuvemshop CDN (`acdn-us.mitiendanube.com`) serves the IDENTICAL content if you replace `.webp` extension with `.jpg` — so normalizing the URL costs nothing and improves rendering.

**Pattern (validated 2026-05-22):**
```js
const normalize = (u) => u && u.replace(/\.webp(\?|$)/i, '.jpg$1');
```

Pair it with a retry on failure: if Z-API returns >=400 or body.error, send again with the original `.webp` URL. Cheap insurance, no cost on the happy path. This is what "guaranteed delivery" looks like in n8n: dual-shot via fallback URL, never relying on a single transport.

## 15. n8n Code/Set nodes: `$node['X']` vs `$('X')` — only the second is callable

When porting V1 code to V2 or reusing snippets, be aware:
- `$node["Name"].json.field` — works ONLY for reading a single scalar (deprecated-ish syntax)
- `$node["Name"].first()` — **NOT a function**, throws TypeError ("first is not a function")
- `$('Name').first().json.field` — correct modern syntax, works in Code, Set, IF, HTTP nodes
- `$('Name').all()` — works for arrays/lists

When migrating from V1 (which used `$node[...]` heavily), do a universal pass that converts both `$node['X']` and `$node["X"]` to `$('X')` in EVERY expression site: Code `jsCode`, HTTP `jsonBody`, HTTP `headerParameters[].value`, Set `assignments[].value`, IF `conditions[].leftValue`/`rightValue`.

A regex pass `re.compile(r"\$node\[['"]([^'"]+)['"]\]") → r"$('\1')"` works.

## 16. n8n Set node `first()` errors when value is reading from a sibling-branch output

The Set node's per-field expression `"={{ $('Other Node').first().json.foo }}"` may error with `first() is only callable on type "Array"` if the referenced node didn't run on the current execution path (different IF branch, or pre-merge). Mitigations:
- Use `$('Other Node').first()?.json?.foo ?? null` defensively in Code nodes (where optional chaining works)
- In Set nodes, prefer wiring data through the linear path (avoid cross-branch references) — Set fields can use `$json.foo` for current input
- If you MUST reference a parallel branch, use Merge node first to combine

## 17. V1 → V2 shipping calc port: dimensions must be the LARGEST product (not arbitrary)

When porting V1's `[AIA - Suporte] [Correios] Calcula Prazo e Preço`, V1 used **hardcoded 30×30×15 / 900g** which underestimates fee for the largest items in the catalog. V2 should query Nuvemshop API once for `variants.depth/width/height/weight`, find the biggest (by volume AND weight), and use those for the Correios POST. This guarantees customer never gets quoted less than actual shipping cost. Validated 2026-05-23 on {{CLIENT}} catalog: biggest = COMBO 5 Kimonos Judo Bronze Adulto Branco (7kg, 40×30×30, vol 36000cm³) vs V1's 900g/13500cm³ — ~62% underestimation in V1.

## 18. V1 → V2 shipping calc port: keep the SP free-shipping range literally

V1's `FreteGratis` Code node has 37 explicit CEP ranges defining "Grande São Paulo". Port these LITERALLY (don't try to compress or generalize — they're business rules, not heuristics). Then implement a fallback path: even when Correios API is down (e.g., expired credentials), the SP-range check can still run from CEP alone, returning "Frete Grátis disponível" without needing Correios. This keeps Grande SP customers served during Correios outages.

## 19. Nuvemshop `/orders?q=N` does NOT filter by order number

The Nuvemshop API's `GET /v1/{store_id}/orders?q=<value>` parameter does a generic full-text search across customer name/email/etc., NOT a precise filter on the `number` field. Passing `q=371` returns the 10 most recent orders, not order #371. To find a specific order by NUMBER, the only reliable pattern is:
1. Fetch a window of recent orders (e.g., `per_page=50`)
2. Filter client-side: `orders.find(o => String(o.number) === requested)`

This is what V2's `Filter By Number` Code node does. Without it, the tool can only return the latest order, never the one the customer asked about.

## 20. n8n connection patterns: every branch must route through Log SQL builder BEFORE Postgres node

When designing tool sub-workflows that LOG every call to `isaque_tool_calls`, ensure EVERY branch reaches the Code node that builds the SQL query (`Build Log Tool Call SQL`) BEFORE reaching the Postgres `Log Tool Call`. A common bug: a "Shape Output OK" set node connects DIRECTLY to `Log Tool Call`, expecting the SQL to be there — but it's not. Postgres receives `$json.sql` as undefined → "Syntax error at line 1 near 'undefined'" → tool fails → agent says "houve um erro no sistema".

Always: `Shape Output (OK or Not Found)` → `Build Log SQL` → `Log Tool Call`.

## 21. Human handoff: mandatory tag in Z-API WhatsApp Business

When handoff_human is triggered, it is NOT ENOUGH to write to `isaque_handoffs` + send a confirmation message to the customer. The human agent only knows they need to respond if the conversation is TAGGED in WhatsApp Business. V1 did this via Z-API:

```
PUT https://api.z-api.io/instances/{instance}/token/{token}/chats/{phone}/tags/{tag_id}/add
Header: Client-Token: {client_token}
```

{{CLIENT}} tags (extracted from V1 SDR Router `credentials-whats`):
- `21` = support (human handoff)
- `22` = in service (bot attending)
- `23` = waiting (waiting for customer)

Without this call, the "needs attention" queue in the WhatsApp Business UI stays empty, even with handoffs registered in the DB. Human agents do not see them.

V2 implementation (FIX32a, 2026-05-24): add HTTP Request node in `[Isaque] V2 Handoff` workflow after `Send Customer Confirmation`, in parallel with `Build Outbound Log SQL`. Set `onError: continueRegularOutput` so a tag failure does not block the handoff (graceful degradation).

## 22. Structured output formatting (order status): list > prose with semicolons

gpt-5 has a natural tendency to inline-chain fields with `;` when it receives a structured JSON object from a tool: "Status: X; Pagamento: Y; Entrega: Z; ...". This is UNREADABLE on WhatsApp in production (one wall of text with no breathing room).

Prompt fix: provide a POSITIVE rule (good example) AND NEGATIVE (bad example) side-by-side, focusing on common order fields (Pagamento, Pedido, Envio, Item, Total, Entrega). Use format `• field: value` (or `- field: value`; the Formatter converts hyphens to `•` via regex `^\s*[-*+]\s+`).

Validated 2026-05-24 on #378 (voided with 6 fields) and #370 (shipped with 2 fields): agent now produces a clean list with a CTA question in a separate `\n\n` chunk.

## 23. Order lookup with email as fallback: non-technical customers rarely have the order number handy

UX pattern validated 2026-05-24: the customer support tool must accept BOTH order number AND customer email as input, with the sub-workflow detecting the type. Typical WhatsApp customer:
- Email is easy to copy/say (10/10 know it)
- Order number is hard to find in email/UI (3/10 know it)

Implementation pattern:
1. Tool accepts 1 generic string input
2. Sub-workflow regex `^[^\s@]+@[^\s@]+\.[^\s@]+$` → email path
3. Email path: fetch /orders?q=email (Nuvemshop API), client-side filter by `customer.email`, sort desc by `created_at`, slice(0,3)
4. Return has `match_type: "number" | "email" | "none"` so the agent's prompt knows how to humanize the response
5. Agent shows a numbered list, customer selects, agent calls the tool AGAIN with the specific number

Without this, the agent ends up asking the customer for something they DON'T HAVE (the order number), generating friction. With it, the customer can unblock themselves using the purchase email.

## Bonus: how to run a real n8n migration when migrations went to wrong DB

If `supabase db push` applied schema to Supabase but workflows actually use a different Postgres credential:
1. Read the migration SQL files
2. Create a temporary n8n workflow: `manualTrigger` (or webhook) → `Postgres (postgres-ia)` with the concatenated migration SQL as a literal query
3. Activate, POST to webhook (if webhook), or execute manually
4. Deactivate + archive (DELETE via API)
5. Document in audit log

This pattern uses the n8n credential directly without needing the DB connection string in `.env`.
