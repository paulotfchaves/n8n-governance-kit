# squads/n8n-ops — fonte AIOX (referência)

Estes são os arquivos do Nova no **formato squad AIOX** (`config.yaml` + `agents/n8n-ops.md`) — a forma
original/rica de onde o `/n8n-ops` nativo foi destilado.

**Para DEV no equipe-invisivel você NÃO precisa disto nem do AIOX.** O agente ativo é nativo:

- `.claude/commands/n8n-ops.md` (raiz do repo) — `/n8n-ops` roda direto no Claude Code, **sem AIOX**.
- `.claude/settings.json` — gates (ask/deny).
- `.mcp.json` — n8n MCP (env `N8N_URL`/`N8N_TOKEN`/`N8N_MCP_TOKEN`).

Mantemos estes arquivos só como **referência** (e para quem rodar o runtime AIOX em outro contexto —
n8n-ops **não pertence ao AIOX**, mas é compatível com ele). O acoplamento AIOX aqui (`activation-instructions`,
`pack`/`squad_type`/`entry_agent`, `knowledge_skills`, handoffs `@dev`/`@architect`/`@devops`) **não é
exigido** pelo agente nativo.
