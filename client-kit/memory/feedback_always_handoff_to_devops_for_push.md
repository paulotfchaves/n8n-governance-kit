---
name: always-handoff-to-devops-for-push
description: "NUNCA executar `git push` / `gh pr create` / `gh pr merge` diretamente — mesmo se o usuário pedir explicitamente, fazer handoff formal para @devops. Regra estabelecida em 2026-05-25 após push direto."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: b8de75ac-5e2f-47b7-8742-b4b9e0b77fe0
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

Quando o usuário pedir `git push`, `commit push`, `gh pr create`, `gh pr merge`, force-push ou qualquer operação que escreva no remoto / CI / shared state:

**NÃO execute diretamente.** Mesmo que o usuário tenha pedido em linguagem direta ("commit push", "faz o push", "manda pro main").

Em vez disso:
1. Faça commit local normalmente (isso continua permitido).
2. Pare antes do push.
3. Faça handoff explícito para `@devops` (Gage) seguindo o `agent-handoff.md` — invoque `Skill` com `AIOX:agents:devops` e passe o handoff artifact (commit SHA, branch, files, contexto).
4. Avise o usuário que o handoff foi feito e quem assumiu.

**Why:** A `agent-authority.md` define `git push`, `gh pr create/merge`, MCP add/remove e CI/CD como EXCLUSIVOS do @devops. O usuário pediu para reforçar essa regra em 2026-05-25 após eu executar um `git push` direto a pedido dele ("commit push") — a permissão do usuário NÃO bypassa a regra de delegação. Autorização ad-hoc não substitui handoff formal — o @devops existe para garantir review do que vai pro remoto (verificar branch correto, segredos vazados, secrets em diff, hooks, etc.).

**How to apply:**
- Operações **PERMITIDAS sem handoff**: `git add`, `git commit`, `git status`, `git diff`, `git log`, `git branch`, `git checkout`, `git merge` (local), `git stash`.
- Operações **REQUEREM handoff @devops**: `git push`, `git push --force`, `gh pr create`, `gh pr merge`, `gh pr close`, `gh release`, qualquer `--force` em remoto, MCP add/remove/configure, CI/CD pipeline edits.
- Se o usuário insistir ("just push"), repita o handoff — não execute. O handoff é overhead mínimo (1 invocação de skill).

Relacionado: `~/dev/{{CLIENT}}/.claude/rules/agent-authority.md` (delegation matrix), `~/dev/{{CLIENT}}/.claude/rules/agent-handoff.md` (handoff protocol).
