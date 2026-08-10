# Architecture

## Two-part overview

```
                        ┌─────────────────────────── YOU (operator) ───────────────────────────┐
  End user opens        │                                                                       │
  the panel   ──token──▶│  onboarding/worker  ──▶  provisioner (Railway engine)                 │
  + client name         │      (token in-flight,        │  infra phase:  n8n + postgres + redis │
                        │       never persisted)        │  env phase:    N8N_URL, WEBHOOK_URL   │
                        │                               │  dns phase:    CNAME + propagation    │
                        │                               │  verify phase: n8n up?                │
                        │                               │  import phase: plants golden template │
                        │                               ▼                                        │
                        │                       templates-catalog/isaque-v1 (IMPORT-SPEC)        │
                        └───────────────────────────────┬───────────────────────────────────────┘
                                                         │ provisions
                                                         ▼
                        ┌──────────────── END USER ENVIRONMENT (own n8n) ─────────────────────┐
                        │  client-kit/  installed:                                              │
                        │   .mcp.json  →  Claude Code/Codex talks to their n8n                 │
                        │   squads/n8n-ops (Nova)  +  squads/tech-search                       │
                        │   knowledge/ + rules/ + memory/  (sanitized guard-rails)             │
                        └───────────────────────────────────────────────────────────────────────┘
```

## Why two separate parts

- **control-plane** runs on your machine/infrastructure. It handles client tokens → kept out of what gets distributed.
- **client-kit** is the folder the client receives. Zero secrets (env vars). Distributable and auditable.

## Security boundary

| Item | Where it lives | Rule |
|------|----------------|------|
| Client Railway token | control-plane, in-flight | use and discard; never KV/DB |
| Client n8n token | their environment's env | injected into `.mcp.json` via `${N8N_TOKEN}` |
| Knowledge (memory/KB) | client-kit, versioned | **sanitized** before inclusion (see protocol) |
| Raw original content | `_staging/` | gitignored, never versioned |

## Build sequence (critical path)

1. Sanitize the 0.8% (memory + KB + rules) → `client-kit/` ← **current step (workflow)**
2. Generalize the engine (cut Z-API/Nuvemshop) → `control-plane/provisioner/`
3. Onboarding shell (HTML + worker) → `control-plane/onboarding/`
4. Package golden Isaque template (IMPORT-SPEC) → `control-plane/templates-catalog/isaque-v1/`
5. Claude-first bundle: `.mcp.json` + squads installed by the worker at the end of provisioning
