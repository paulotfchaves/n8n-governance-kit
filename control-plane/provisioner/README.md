# provisioner — Railway provisioning engine (generic)

> Status: **skeleton**. Reuse base: private reference repo (phase-based CLI engine).

## What to reuse from the private reference repo

| Keep (generalize) | Cut (specific to the original client) |
|----------------------|------------------------------|
| `phase-infra.mjs` — creates Railway project + deploys n8n + worker + postgres + redis | `phase-zapi.mjs` — Z-API/WhatsApp instance |
| `phase-env.mjs` — sets `N8N_EDITOR_BASE_URL`, `WEBHOOK_URL` | OAuth/Nuvemshop collection (`nuvemshop-app/`) |
| `phase-dns.mjs` — Cloudflare CNAME + propagation poll | Auto-trigger orchestrator Phase D (`provisioner/auto-provision-loop.mjs`) |
| `phase-verify.mjs` — validates n8n is running | SOPS/age multi-secret (simplify to local `.env`) |
| `phase-import.mjs` + IMPORT-SPEC — plants template with ID-remap | Client-specific FAQ seeds |
| Per-phase idempotency (resource exists? reuse/skip) | — |

## Input contract

```
RAILWAY_TOKEN=<token> node railway-provision.mjs --name "<Client>" --i-confirmed-smoke-tested
# token also via stdin (pipe); NEVER via argv (it shows up in ps aux / shell history)
# without --i-confirmed-smoke-tested, only --dry-run is allowed
```

- **RAILWAY_TOKEN**: consumed **in-flight** (env or stdin), never persisted or logged.
- Output: `{ n8n_url, n8n_token, n8n_mcp_token }`. The API key and MCP token are minted automatically
  by `setupN8nInstance` during provisioning (`railway-provision.mjs:130-133` — VALIDATED E2E 2026-08-10).
  No manual action from the user is needed to generate the keys.
- Failure mid-run → automatic **rollback** (deletes the Railway project, leaves no garbage in the user's account).

## Pending decision

Single-tenant manual (user runs once) → **no** always-on orchestrator needed. Cut Phase D.
