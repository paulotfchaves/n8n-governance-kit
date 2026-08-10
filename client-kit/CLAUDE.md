# Governed n8n operation — project instructions

This project operates an n8n instance with **maximum governance**. The assistant (Claude Code) is the
operator. No automation runs, activates, or is modified without explicit approval.

## First: `/configurar`

Before operating n8n, run **`/configurar`** once — it defines how Nova communicates with you (language
level + autonomy) and writes `preferencias.json`. Until it is filled in, the
`preferencias-gate.sh` hook **blocks mutations** (read-only access remains open). Both Claude **and** Codex read that file.

## How to operate

Type **`/n8n-ops`** to activate Nova (the guardian). She applies approval gates, backup before
modifying, audit log, and rollback. For read-only inspection (list, view execution) she acts directly; for
any mutation she asks for confirmation — and the harness does too (`.claude/settings.json`).

## Embedded knowledge (consult before building)

| Folder | Contents |
|--------|----------|
| `knowledge/` | APIs (Z-API, Nuvemshop, Correios, OpenAI), prompt/AI patterns, n8n platform, real pitfalls |
| `memory/` | empirical gold rules (production scars) — read `MEMORY.md` as the index |
| `memory/learned/` | auto-recorded learnings from YOUR n8n (failures turned into rules) — read before touching a flow that has already failed |
| `rules/n8n-governance.md` | mutation rules: backup→commit→mutate, naming, error-trigger, native-first MCP |

## Vocabulary translation (important)

The embedded knowledge was distilled from a multi-agent environment. In this bundle the agents
`@dev`, `@architect`, `@sm`, `@po`, `@pm`, `@devops` **do not exist**. Where the memories mention them, translate:

| Original text | Meaning here |
|---------------|--------------|
| "delegate to @dev / @architect" | **you (the assistant)** do it, following the rules |
| "handoff to @devops (push/deploy/Railway)" | **sensitive operation**: stop and confirm with the user |
| "@sm/@po/stories/epics/story-draft" | the operator's workflow — there is no AIOX ceremony here |

The lesson behind each rule remains valid — only "who executes" changes to "you + user confirmation".

## Credentials (two DISTINCT secrets — do not confuse)

- **N8N_URL** = your n8n instance address (returned by provisioning, e.g. `https://xxx.up.railway.app`).
- **N8N_TOKEN** = the **n8n API key** — generate it at `<N8N_URL>/settings/api`. **NOT the Railway token.**

Both live in `.claude/settings.local.json` (under `env`), never versioned. Before operating, validate:
`bash .claude/hooks/n8n-check.sh` (tests instance + token).

## Canonical conventions (take precedence over `rules/` and `memory/`)

- Workflow backups: `workflows/backups/<id>__<slug>__<UTC>.json`
- Audit log: `docs/n8n-ops-log/<date>-ops-log.md`
- The agent is the slash command **`/n8n-ops`**. This bundle has **no `squads/`** and no AIOX agents. Where `rules/`
  or `memory/` reference `squads/n8n-ops/` or other agents, what is described here prevails.

## Non-negotiable rules

1. **Backup before modifying** any workflow/credential.
2. **Validation only counts as E2E real** — SDK/pin give false positives.
3. **Risk integrations test in isolation** (copy routed through a test number) before touching production.
4. **Push/deploy is sensitive** — always confirm with the user.
5. **Auto-learning** — every test/execution failure is captured; after fixing, run `/aprender` (becomes a rule in `memory/learned/`). Read `memory/learned/` before touching a flow that has already failed.
