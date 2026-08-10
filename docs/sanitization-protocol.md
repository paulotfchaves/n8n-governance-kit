# Sanitization Protocol

> Operator rule: **remove ONLY sensitive data, without breaking context, and annotate what was
> sanitized.** Replacing with a placeholder (not deleting) preserves the lesson the data taught.

## Substitution table (calibrated against real sources)

| Category | Real values detected | Becomes | Action |
|----------|---------------------|---------|--------|
| Tenant phone | real WhatsApp numbers (DDI 55/44) detected in sources | `{{TENANT_PHONE}}` | replace |
| Already-generic placeholder | `5511999999999`, `5511955550000`, `you@example.com`, `hello@info.n8n.io` | — | **keep** |
| Private instance | specific instance host (e.g.: `<slug>.easypanel.host`) | `{{N8N_INSTANCE_URL}}` | replace |
| n8n resource IDs (16-20 alnum) | workflow/credential/execution IDs (mixed alphanumeric strings) | `{{WORKFLOW_ID}}` / `{{CREDENTIAL_ID}}` / `{{EXECUTION_ID}}` (by context) | replace |
| Client name | original client name/slug and their chat table | `{{CLIENT}}` / `{{CLIENT_CHAT_TABLE}}` | replace |
| Tokens / JWT / API keys | any literal secret | `{{REDACTED}}` | remove value |

## What NOT to touch (technical context, not sensitive data)

- Product/example names: **`Isaque`** (canonical template), **`Nova`** (agent name)
- Technologies and libs: `gpt-5`, `gpt-5-mini`, `Z-API`, `Nuvemshop`, `Correios`, `OpenAI`, `Redis`, `Postgres`, n8n node names
- The generic fact "self-hosted Community on Easypanel" (the word Easypanel as a platform, without the host)
- Numbers, dates, and metrics from lessons (11 bugs, 12/12, contextWindowLength=25, etc.)

## Mandatory annotation

**`.md` files** — frontmatter (create or merge):
```yaml
---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) → placeholders; technical context preserved verbatim"
---
```

**`.yaml` files** — comment on the first line:
```yaml
# SANITIZED 2026-06-16: tenant data → placeholders; technical context preserved
```

## Adversarial verification (handoff gate)

Each file goes through a verifier whose sole mission is to **find remaining leaks**
(default = dirty if in doubt). Zero unmarked leaks is the condition for handoff (rule AN005).
Full report in `sanitization-report.md`.
