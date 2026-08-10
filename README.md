# Equipe Invisível

> Sistema/comunidade **Equipe Invisível** — um time de agentes que opera teu n8n nos bastidores.
> Empacota uma forma **governada** de operar n8n via agentes de IA (Claude Code primeiro; Codex
> depois) e provisiona a infra para um usuário leigo.

## O que é (e o que NÃO é)

Não é "mais um template Railway + n8n". O cano (provisionar n8n) é commodity.
O produto é o **conhecimento operacional cicatrizado** que faz o fluxo do leigo **não quebrar em
produção** — destilado de um build real (Isaque v2) e embalado como guard-rails que o agente aplica
sozinho. Ver `docs/pareto-ao-cubo.md` para o diagnóstico que define o escopo.

## Duas partes

```
control-plane/   → o que VOCÊ (operador) roda para provisionar o cliente
  provisioner/       motor genérico Railway (n8n + postgres + redis)  — base: cliente-b
  onboarding/        kit-builder (monta o client-kit) + email-worker (captura license key); o
                     provision roda via control-service
  templates-catalog/ catálogo de starters; v1 = 1 golden (Isaque) + slot documentado

client-kit/      → o que o LEIGO recebe no ambiente n8n provisionado dele
  .mcp.json          MCP n8n-native + n8n-api, zero-secret (envvars)
  squads/n8n-ops/    agente Nova: gates de aprovação, backup, audit, rollback
  squads/tech-search/ busca de tecnologia para integração de fluxos
  knowledge/         KB destilada e SANITIZADA (APIs, patterns, platforms, pitfalls)
  rules/             governança de criação de fluxo (n8n-governance)
  memory/            18 regras-ouro empíricas, sanitizadas

docs/            → arquitetura, diagnóstico Pareto, protocolo de sanitização
_staging/        → scratch gitignored (não versiona segredo)
```

## Princípio-guia

> **0,8% produz 51%. O 0,8% é a cicatriz, não o cano.** — Curadoria > Volume.
