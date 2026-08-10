# Arquitetura

## Visão de duas partes

```
                        ┌─────────────────────────── VOCÊ (operador) ──────────────────────────┐
  Leigo abre            │                                                                       │
  o painel    ──token──▶│  onboarding/worker  ──▶  provisioner (motor Railway)                  │
  + nome cliente        │      (token in-flight,        │  fase infra:  n8n + postgres + redis  │
                        │       nunca persistido)       │  fase env:    N8N_URL, WEBHOOK_URL    │
                        │                               │  fase dns:    CNAME + propagação      │
                        │                               │  fase verify: n8n no ar?              │
                        │                               │  fase import: planta template golden  │
                        │                               ▼                                        │
                        │                       templates-catalog/isaque-v1 (IMPORT-SPEC)        │
                        └───────────────────────────────┬───────────────────────────────────────┘
                                                         │ provisiona
                                                         ▼
                        ┌──────────────── AMBIENTE DO LEIGO (n8n próprio) ─────────────────┐
                        │  client-kit/  instalado:                                          │
                        │   .mcp.json  →  Claude Code/Codex fala com o n8n DELE             │
                        │   squads/n8n-ops (Nova)  +  squads/tech-search                    │
                        │   knowledge/ + rules/ + memory/  (guard-rails sanitizados)        │
                        └───────────────────────────────────────────────────────────────────┘
```

## Por que duas partes separadas

- **control-plane** roda na sua máquina/infra. Toca tokens de cliente → fica fora do que se distribui.
- **client-kit** é a pasta que o cliente recebe. Zero segredo (envvars). É distribuível e auditável.

## Fronteira de segurança

| Item | Onde vive | Regra |
|------|-----------|-------|
| Token Railway do cliente | control-plane, in-flight | usar e descartar; nunca KV/DB |
| Token n8n do cliente | env do ambiente dele | injetado no `.mcp.json` via `${N8N_TOKEN}` |
| Conhecimento (memory/KB) | client-kit, versionado | **sanitizado** antes de entrar (ver protocolo) |
| Acervo bruto original | `_staging/` | gitignored, nunca versionado |

## Sequência de construção (caminho crítico)

1. Sanitizar o 0,8% (memory + KB + rules) → `client-kit/` ← **passo atual (workflow)**
2. Generalizar o motor (cortar Z-API/Nuvemshop) → `control-plane/provisioner/`
3. Casca de onboarding (HTML + worker) → `control-plane/onboarding/`
4. Empacotar template golden Isaque (IMPORT-SPEC) → `control-plane/templates-catalog/isaque-v1/`
5. Bundle Claude-first: `.mcp.json` + squads instalados pelo worker no fim do provision
