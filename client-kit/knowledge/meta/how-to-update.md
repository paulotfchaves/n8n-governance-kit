---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---
# How to maintain `~/.claude/knowledge-base/`

This is a durable, cross-codebase memory for Claude agents. The goal is that **future sessions in unrelated projects** can read this and avoid relearning the same lessons.

## When to update (triggers)

Update the KB BEFORE the conversation ends if ANY of the following happened in the session:

1. **Discovered a non-obvious API behavior** — a vendor API silently 200s on invalid input, a documented field doesn't exist, a query param doesn't behave as documented, auth requires a non-standard header, etc.
2. **Found an n8n (or other platform) pitfall** worth saving — expression syntax error, sub-workflow input mapping issue, race condition, etc.
3. **Refined a prompt engineering pattern that worked** — moved from N/M turns to N+x/M after a specific change. Or found a pattern that DID NOT work and should be avoided.
4. **Built a tool design pattern** that should be reusable — guard before side effect, fallback path, single-input + internal lookup, etc.
5. **Validated a UX rule** in production — formatting, chunking, greeting, handoff flow.

If the session was just bug fixing or building features for that specific project's domain (not generalizable), no update needed.

## How to update

1. **Identify the affected file** — usually `apis/<vendor>.yaml`, `platforms/<platform>.yaml`, or `patterns/<topic>.yaml`. If it's a project-specific pitfall worth indexing, add to the relevant `pitfalls/<project>.yaml` AND cross-reference into the domain file.
2. **Search for an existing entry first** — `grep -ri "<key term>" ~/.claude/knowledge-base/`. If the entry exists, UPDATE it (re-validate date, refine description). Don't duplicate.
3. **Use the YAML schema** from `INDEX.md`:
   - `id` = unique kebab-case slug
   - `severity` = critical | high | medium | low | info
   - `status` = validated | experimental | deprecated
   - `validated_date` = today (YYYY-MM-DD)
   - `description` = the body (why it matters, what to do)
   - `example_good` / `example_bad` = optional code samples
   - `workaround` = optional
   - `related` = other ids for cross-linking
4. **Link aggressively** via `related: [other_ids]`. Pitfalls usually cluster.
5. **Update the master `INDEX.md`** if you added a new file or significantly expanded a section.

## Rules

- **No theoretical content.** Every entry must reference a real failure mode or working pattern observed in a real run.
- **Project-specific stays in the project.** Codebase-only details (specific table names, specific phone numbers, specific tokens) belong in the project's own `docs/`. The KB has GENERALIZABLE patterns.
- **Severity discipline.** `critical` = blocks production. `info` = nice-to-know. Most entries are `medium` or `high`.
- **Date your entries.** APIs evolve. `validated_date` lets future-you know how stale the entry is.
- **Overwrite, don't accumulate.** When re-validating, replace the old entry. Don't keep stale snapshots; commit history covers that.
- **English for keys, native language for body OK.** Schema fields in English (id, title, severity). Description and examples can be in PT-BR (or whatever language fits the project), but make the SEARCHABLE parts (id, title, tags) English for cross-project grep.

## Anti-patterns (what NOT to put here)

- Project-specific code snippets that hardcode tenant IDs, phone numbers, credentials
- Day-to-day bug fixes that aren't pattern-level lessons
- "How to use library X" generic tutorials (those live in vendor docs)
- Long meditative reflections — keep it punchy, ID + description ≤ 200 lines

## Auto-capture protocol

The CLAUDE.md global file (~/.claude/CLAUDE.md) has a directive that triggers KB review at session end. Plus a `Stop` hook (see `meta/triggers.yaml`) that surfaces unsaved learnings.

Even if neither fires, applying the "update before ending the conversation" trigger above is the contract.
