---
description: Configura como a Nova fala com você (nível de linguagem + autonomia). Roda 1 vez, antes de operar o n8n.
---

# ⚙️ /configurar — ajuste a Nova ao seu jeito

Você vai preencher o `preferencias.json` (Claude **e** Codex leem ele antes de agir). Leva 30 segundos.

## Passos

1. Leia `preferencias.json`. Se `preenchido` já for `true`, diga o que está configurado e pergunte se a pessoa quer **reconfigurar** ou **manter**. Se quiser manter, encerre.

2. Faça as 3 perguntas abaixo numa única mensagem (use o tool **AskUserQuestion** se estiver disponível; senão, pergunte em texto e aceite a resposta livre):

   **a) Nível de linguagem** (`nivel_linguagem`):
   - `extremo` — "Leigo total: explique tudo por analogia, nunca mostre ID/expressão/código cru sem traduzir."
   - `nocao` — "Tenho alguma noção: pode usar termos como 'workflow', 'webhook', mas explique o resto."
   - `tecnico` — "Entendo API/token/JSON: pode ser direto, mostrar IDs e expressões."

   **b) Autonomia** (`autonomia`):
   - `pergunta_sempre` — "Me pergunte a cada passo antes de agir."
   - `equilibrado` — "Aja no que é seguro/reversível, confirme o que muda produção."
   - `age_sozinha` — "Seja proativa; só pare no que o harness exigir (mutação/delete)."

   **c) Nome do negócio** (`nome_negocio`): texto livre (ex: "Loja da Ana").

3. Grave o `preferencias.json` com as respostas e **`"preenchido": true`** (mantenha `idioma: "pt-BR"`). Confirme: "Pronto — agora falo no nível **{nivel}** e ajo de forma **{autonomia}**."

## Importante

- `autonomia` muda só **quanto a Nova fala/age sozinha** — **nunca** burla os gates de segurança do harness (`ask` em mutação, `deny` em delete). Segurança é física, não preferência.
- Enquanto `preenchido` for `false`, o hook `preferencias-gate.sh` **bloqueia mutações** no n8n (leitura continua liberada). Por isso `/configurar` vem primeiro.
