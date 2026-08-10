# squads/n8n-ops — AIOX source (reference)

These are Nova's files in the **AIOX squad format** (`config.yaml` + `agents/n8n-ops.md`) — the
original/rich form from which the native `/n8n-ops` was distilled.

**For DEV on equipe-invisivel you do NOT need this or AIOX.** The active agent is native:

- `.claude/commands/n8n-ops.md` (repo root) — `/n8n-ops` runs directly in Claude Code, **no AIOX**.
- `.claude/settings.json` — gates (ask/deny).
- `.mcp.json` — n8n MCP (env `N8N_URL`/`N8N_TOKEN`/`N8N_MCP_TOKEN`).

We keep these files only as **reference** (and for anyone running the AIOX runtime in another context —
n8n-ops **does not belong to AIOX**, but is compatible with it). The AIOX coupling here (`activation-instructions`,
`pack`/`squad_type`/`entry_agent`, `knowledge_skills`, handoffs `@dev`/`@architect`/`@devops`) **is not
required** by the native agent.
