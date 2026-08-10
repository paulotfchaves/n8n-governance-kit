# provisioner — motor de provisionamento Railway (genérico)

> Status: **esqueleto**. Base de reaproveitamento: repo privado de referência (motor CLI por fases).

## O que reaproveitar do repo privado de referência

| Manter (generalizar) | Cortar (específico do genio) |
|----------------------|------------------------------|
| `phase-infra.mjs` — cria projeto Railway + deploy n8n + worker + postgres + redis | `phase-zapi.mjs` — instância Z-API/WhatsApp |
| `phase-env.mjs` — seta `N8N_EDITOR_BASE_URL`, `WEBHOOK_URL` | OAuth/coleta Nuvemshop (`nuvemshop-app/`) |
| `phase-dns.mjs` — CNAME Cloudflare + poll propagação | Orquestrador auto-trigger Fase D (`provisioner/auto-provision-loop.mjs`) |
| `phase-verify.mjs` — valida n8n no ar | SOPS/age multi-secret (simplificar p/ `.env` local) |
| `phase-import.mjs` + IMPORT-SPEC — planta template com ID-remap | seeds FAQ específicos da loja |
| Idempotência por fase (recurso existe? reusa/skip) | — |

## Contrato de entrada

```
RAILWAY_TOKEN=<token> node railway-provision.mjs --name "<Cliente>" --i-confirmed-smoke-tested
# token também via stdin (pipe); NUNCA via argv (fica em ps aux / shell history)
# sem --i-confirmed-smoke-tested, só --dry-run é permitido
```

- **RAILWAY_TOKEN**: consumido **in-flight** (env ou stdin), nunca persistido nem logado.
- Saída: `{ n8n_url, n8n_token, n8n_mcp_token }`. A API key e o MCP token são mintados automaticamente
  por `setupN8nInstance` durante o provisionamento (`railway-provision.mjs:130-133` — VALIDADO E2E 2026-08-10).
  Nenhuma ação manual do usuário é necessária para gerar as chaves.
- Falha no meio → **rollback** automático (deleta o projeto Railway, não deixa lixo na conta do leigo).

## Decisão pendente

Single-tenant manual (leigo roda 1×) → **não** precisa do orquestrador always-on. Cortar a Fase D.
