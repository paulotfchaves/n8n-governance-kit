# Protocolo de Sanitização

> Regra do operador: **remover SOMENTE o dado sensível, sem quebrar o contexto, e anotar que foi
> sanitizado.** Substituir por placeholder (não deletar) preserva a lição que o dado ensinava.

## Tabela de substituição (calibrada nas fontes reais)

| Categoria | Valores reais detectados | Vira | Ação |
|-----------|--------------------------|------|------|
| Telefone do tenant | `447729602404`, `5511917613064`, `5511943356853`, `554192909496`, `5541992909496` | `{{TENANT_PHONE}}` | substituir |
| Placeholder já-genérico | `5511999999999`, `5511955550000`, `you@example.com`, `hello@info.n8n.io` | — | **manter** |
| Instância privada | `kfjjti.easypanel.host`, `*.easypanel.host` (host específico) | `{{N8N_INSTANCE_URL}}` | substituir |
| IDs de recurso n8n (16-20 alnum) | `8Xz3u5moM0jGsvLl`, `JYfFlkqqg09B18nn`, … | `{{WORKFLOW_ID}}` / `{{CREDENTIAL_ID}}` / `{{EXECUTION_ID}}` (pelo contexto) | substituir |
| Nome do cliente | `Kimonos do Cliente`, `cliente`, `cliente-a`, `cliente9` (tabela de chat) | `{{CLIENT}}` / `{{CLIENT_CHAT_TABLE}}` | substituir |
| Tokens / JWT / API keys | qualquer segredo literal | `{{REDACTED}}` | remover valor |

## O que NÃO tocar (é contexto técnico, não dado sensível)

- Nomes do produto/exemplo: **`Isaque`** (template canônico), **`Nova`** (nome do agente)
- Tecnologias e libs: `gpt-5`, `gpt-5-mini`, `Z-API`, `Nuvemshop`, `Correios`, `OpenAI`, `Redis`, `Postgres`, nomes de nós n8n
- O fato genérico "self-hosted Community no Easypanel" (a palavra Easypanel como plataforma, sem o host)
- Números, datas e métricas das lições (11 bugs, 12/12, contextWindowLength=25, etc.)

## Anotação obrigatória

**Arquivos `.md`** — frontmatter (criar ou mesclar):
```yaml
---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) → placeholders; contexto técnico preservado verbatim"
---
```

**Arquivos `.yaml`** — comentário na primeira linha:
```yaml
# SANITIZED 2026-06-16: tenant data → placeholders; contexto técnico preservado
```

## Verificação adversarial (gate de handoff)

Cada arquivo passa por um verificador cuja única missão é **encontrar vazamento remanescente**
(default = sujo se houver dúvida). Zero vazamentos não-marcados é condição para o handoff (regra AN005).
Relatório completo em `sanitization-report.md`.
