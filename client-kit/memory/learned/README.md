# memory/learned/ — aprendizados auto-registrados

Cada arquivo aqui é uma **cicatriz** do n8n DESTE usuário: uma falha que aconteceu, foi corrigida, e
virou regra pra não repetir. A Nova grava via **`/aprender`** e **consulta esta pasta antes de
construir/consertar** — é o anti-erro-consecutivo.

## Formato (um arquivo por aprendizado)

```markdown
---
name: <slug>
description: "<sintoma + correção, 1 linha>"
metadata: { type: learned, workflow_id: "<id>", date: "<UTC>" }
---
**Sintoma:** o erro real.
**Causa:** por que aconteceu.
**Correção:** o que resolveu (confirmado E2E real).
**Como evitar:** a regra acionável (o que checar ANTES da próxima vez).
```

## Como o loop funciona

1. `capture-failure.sh` (hook) registra **toda** execução/teste com erro em `docs/n8n-ops-log/learning-queue.jsonl`.
2. `/aprender` destila as falhas abertas em arquivos aqui + indexa no `MEMORY.md`.
3. `learn-gate.sh` (Stop hook) lembra de rodar `/aprender` se sobraram falhas abertas.
4. A Nova lê esta pasta antes de mexer num fluxo → não repete o erro.

> Versionável de propósito (não é segredo) — é a memória de produção da sua operação.
