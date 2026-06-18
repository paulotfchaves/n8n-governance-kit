---
description: Converte falhas de n8n (testadas e corrigidas) em aprendizados versionados, pra a Nova não repetir o erro.
argument-hint: "[opcional: o que aprender; vazio = processa a fila de falhas]"
---

# 🧠 /aprender — registrar aprendizado (auto-learn)

Fecha o loop **testou → errou → acertou → aprendeu**. Cada falha de n8n vira um arquivo em
`memory/learned/`, que a Nova consulta antes da próxima operação parecida.

## Passos (a Nova segue isto)

1. **Pegue as falhas abertas.** Leia `docs/n8n-ops-log/learning-queue.jsonl` e filtre `"status":"open"`.
   (Se `$ARGUMENTS` descreve um aprendizado específico, use-o; senão, processe a fila.)

2. **Para cada falha**, junte o contexto da sessão (o que você tentou, o erro, e **como consertou**) e
   grave `memory/learned/<UTC>-<slug>.md` com:
   ```markdown
   ---
   name: <slug>
   description: "<1 linha: sintoma + correção>"
   metadata: { type: learned, workflow_id: "<id>", date: "<UTC>" }
   ---
   **Sintoma:** o que falhou (mensagem de erro real).
   **Causa:** por que falhou.
   **Correção:** o que você mudou pra resolver (E2E real confirmado).
   **Como evitar:** a regra acionável pra não repetir (o que checar ANTES da próxima vez).
   ```
   Linguagem no nível do `preferencias.json`. Um arquivo por aprendizado.

3. **Indexe.** Adicione uma linha em `memory/MEMORY.md`, seção **Aprendizados (auto)**:
   `- [<descrição>](learned/<UTC>-<slug>.md) — <como evitar, em 1 linha>`

4. **Feche a fila.** Marque as entradas processadas como `"status":"resolved"` no `learning-queue.jsonl`
   (reescreva as linhas; não apague o histórico). Confirme: *"Registrei N aprendizado(s); a Nova vai consultar antes de repetir."*

## Quando rodar
- Sempre que consertar um fluxo que falhou num teste/execução.
- Quando o Stop hook `learn-gate.sh` avisar que há falhas abertas.
- Antes de mexer num workflow que já te deu erro: **leia `memory/learned/` primeiro** (é o anti-erro-consecutivo).

## Regras
- Aprendizado é **acionável** (o "Como evitar" é o que importa) — não um diário.
- Não invente: só registre o que foi **confirmado E2E real**.
- `memory/learned/` é versionável (não é segredo) — é a sabedoria acumulada do n8n do usuário.
