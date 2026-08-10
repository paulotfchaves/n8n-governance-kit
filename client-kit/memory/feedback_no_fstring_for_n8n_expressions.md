---
name: no-fstring-for-n8n-expressions
description: "Never use Python f-strings to build n8n expressions with `={{ }}` — double braces collapse to single braces and n8n silently rejects it until runtime."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: b8de75ac-5e2f-47b7-8742-b4b9e0b77fe0
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

When patching n8n workflows via Python (generating JSON for `n8n_update_workflow` or a direct PUT), **never** use f-strings to build field values that contain `={{ ... }}` expressions.

**Why:** Python f-strings interpret `{{` as literal `{` and `}}` as `}`. Result: `={{ "url" + $json.x }}` becomes `={ "url" + $json.x }`. n8n accepts the JSON (passes schema validation), writes it to the database, and only blows up at execution time with `Invalid URL: { ... }. URL must start with "http"`. This happened on 2026-05-25 in V2 Inbound (Remove Tag Suporte) — the reset chain stopped at step 3 after having already cleared chat memory and Redis, leaving a partial state with no confirmation message.

**How to apply:**
- Use normal string concatenation (`+`) or `.format()` when building URLs/expressions with `={{ }}` in Python.
- If you must use f-strings, escape with 4 braces: `f"={{{{ \"{url}\" + $node[...]... }}}}"` → produces `={{ "url" + ... }}`. But simple concatenation is more readable.
- Pre-validation: after generating the JSON, grep for `"={ ` (space after a single brace) — if found, the expression is broken. Correct expressions start with `"={{ `.

Related: [[feedback-n8n-real-e2e-validation-only]] — SDK validation does not catch this; only a real E2E test exposes the bug.
