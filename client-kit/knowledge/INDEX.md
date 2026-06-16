---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---
# Claude Knowledge Base

Persistent, cross-codebase learnings curated by Nova (n8n-ops agent) and other Claude agents. Authoritative source for non-obvious behaviors, pitfalls, and patterns worth not rediscovering.

**Loading model: opt-in per project.** Claude does NOT auto-load this KB in every session — that would pollute context for projects unrelated to the covered domains.

Projects that benefit from the KB (n8n / WhatsApp / Brazilian e-commerce stacks) opt in by referencing it in their own `.claude/CLAUDE.md`. See `meta/setup-in-new-codebase.md` for the canonical opt-in template (look for the section "Knowledge Base — opt-in").

The opt-in CLAUDE.md spells out:
- Which file to load based on the conversation domain
- When to update the KB (5 triggers)
- Anti-patterns to avoid

Projects not opted in keep their context clean.

An optional Stop hook can also gate on the opt-in heuristic (grep for "knowledge" in project CLAUDE.md), so reminders only fire in relevant projects.

## Structure

```
client-kit/knowledge/
├── INDEX.md                ← you are here
├── apis/                   ← per-vendor API quirks, auth, schemas
├── platforms/              ← per-platform (n8n, etc.) quirks
├── patterns/               ← reusable architectural/UX patterns
├── pitfalls/               ← per-project consolidated gotchas
└── meta/                   ← how to maintain this KB
```

## Quick map

| Domain | File | Validated for |
|--------|------|---------------|
| **APIs** ||
| Z-API (WhatsApp BR provider) | `apis/z-api.yaml` | {{CLIENT}} (Isaque V2, 2026-05) |
| Nuvemshop / Tiendanube | `apis/nuvemshop.yaml` | {{CLIENT}} |
| Correios (Brasil postal) | `apis/correios.yaml` | {{CLIENT}} |
| OpenAI (gpt-5 specifics) | `apis/openai.yaml` | {{CLIENT}} via LangChain n8n |
| **Platforms** ||
| n8n (LangChain AI Agent, toolWorkflow, Code, Postgres, Redis) | `platforms/n8n.yaml` | {{CLIENT}} |
| **Patterns** ||
| AI Agent system prompts | `patterns/ai-agent-prompts.yaml` | {{CLIENT}} + automacoes-n8n (SDR Nina) |
| Hallucination prevention | `patterns/hallucination-prevention.yaml` | {{CLIENT}} + automacoes-n8n (SDR Nina) |
| Tool design (toolWorkflow / function-calling) | `patterns/tool-design.yaml` | {{CLIENT}} |
| Chat memory architectures | `patterns/memory-systems.yaml` | {{CLIENT}} + automacoes-n8n (SDR Nina) |
| Conversational UX (WhatsApp/chat formatting) | `patterns/conversational-ux.yaml` | {{CLIENT}} |
| **Pitfalls** ||
| Isaque V2 consolidated (23+ pitfalls from build sessions) | `pitfalls/n8n-isaque-v2.yaml` | {{CLIENT}} |
| **Meta** ||
| How to update this KB | `meta/how-to-update.md` | self |
| Auto-capture triggers | `meta/triggers.yaml` | self |
| **Runbook: ativar em outra codebase** | `meta/setup-in-new-codebase.md` | self |

## YAML schema (each entry)

```yaml
- id: unique-slug
  title: Short imperative title
  category: api | platform | pattern | pitfall
  subcategory: z-api | nuvemshop | n8n | prompt-engineering | etc
  severity: critical | high | medium | low | info
  status: validated | experimental | deprecated
  source_codebase: project-name
  validated_date: YYYY-MM-DD
  description: |
    Full body — what the issue is, why it matters.
  example_bad: |
    Optional code example showing the wrong pattern.
  example_good: |
    Optional code example showing the right pattern.
  workaround: |
    How to handle if you can't avoid it.
  related: [other_ids]
  tags: [tag1, tag2]
```

## Rules of engagement

1. **Cross-codebase first.** Only put here what's reusable. Project-specific stuff stays in the project's own `docs/`.
2. **Validated > documented.** Every entry must reference a real failure mode or working pattern observed in a real run. No theory.
3. **Severity matters.** `critical` = blocks production. `info` = nice-to-know.
4. **Date your entries.** APIs change; mark `validated_date` so future you knows how stale.
5. **Update by overwrite, not append.** When you re-validate, replace the old entry — don't accumulate stale snapshots.
6. **Link aggressively.** Pitfalls usually relate; cross-reference via `related:`.

See `meta/how-to-update.md` for the maintenance protocol.
