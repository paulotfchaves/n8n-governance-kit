---
name: no-fstring-for-n8n-expressions
description: "Nunca usar Python f-strings para montar expressões n8n com `={{ }}` — as chaves duplas colapsam em chaves simples e o n8n rejeita silenciosamente até a runtime."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: b8de75ac-5e2f-47b7-8742-b4b9e0b77fe0
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

Quando estiver patcheando workflows n8n via Python (gerar JSON pra `n8n_update_workflow` ou PUT direto), **nunca** use f-string pra montar valores de campo que contenham expressões `={{ ... }}`.

**Why:** Python f-string interpreta `{{` como literal `{` e `}}` como `}`. Resultado: `={{ "url" + $json.x }}` vira `={ "url" + $json.x }`. O n8n aceita o JSON (passa schema validation), grava no banco, e só explode na execução com `Invalid URL: { ... }. URL must start with "http"`. Aconteceu em 2026-05-25 no V2 Inbound (Remove Tag Suporte) — chain de reset parou no 3º passo após já ter limpado chat memory e Redis, gerando estado parcial sem mensagem de confirmação.

**How to apply:**
- Use concatenação normal de strings (`+`) ou `.format()` ao montar URLs/expressões com `={{ }}` no Python.
- Se precisar f-string, escape com 4 chaves: `f"={{{{ \"{url}\" + $node[...]... }}}}"` → produz `={{ "url" + ... }}`. Mas a concatenação simples é mais legível.
- Pré-validação: depois de gerar o JSON, grep por `"={ ` (espaço após uma chave) — se aparecer, expression quebrada. Expressões corretas começam com `"={{ `.

Relacionado: [[feedback-n8n-real-e2e-validation-only]] — SDK validation não pega isso; só E2E real exposta o bug.
