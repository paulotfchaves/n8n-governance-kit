# provisioner — motor de provisionamento Railway (genérico)

> Status: **esqueleto**. Base de reaproveitamento: `cliente-b/plataforma/genio/` (motor CLI por fases).

## O que reaproveitar do cliente-b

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
- Saída: `{ n8n_url, n8n_token }`. Hoje `n8n_token` = `null` (stub) → o usuário gera a API key em
  `<n8n_url>/settings/api` e cola em `.claude/settings.local.json` (ver `client-kit/install.sh`).
  Mint automático da API key é item pendente, marcado `[VERIFY]` no código.
- Falha no meio → **rollback** automático (deleta o projeto Railway, não deixa lixo na conta do leigo).

## Decisão pendente

Single-tenant manual (leigo roda 1×) → **não** precisa do orquestrador always-on. Cortar a Fase D.
