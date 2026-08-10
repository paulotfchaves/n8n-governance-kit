---
name: always-handoff-to-devops-for-push
description: "NEVER run `git push` / `gh pr create` / `gh pr merge` directly — even if the user asks explicitly, do a formal handoff to @devops. Rule established on 2026-05-25 after a direct push."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: b8de75ac-5e2f-47b7-8742-b4b9e0b77fe0
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

When the user asks for `git push`, `commit push`, `gh pr create`, `gh pr merge`, force-push, or any operation that writes to remote / CI / shared state:

**DO NOT execute directly.** Even if the user asked in plain language ("commit push", "push it", "send to main").

Instead:
1. Do the local commit normally (this is still allowed).
2. Stop before the push.
3. **Ask for explicit user confirmation** — push/PR is a sensitive operation. Show the branch, commit SHA and files, and proceed only with a "yes". (The kit has no `@devops`; "handoff to @devops" = stop and confirm — see `CLAUDE.md` → Vocabulary translation.)
4. Inform the user what was/will be sent.

**Why:** `agent-authority.md` defines `git push`, `gh pr create/merge`, MCP add/remove, and CI/CD as EXCLUSIVE to @devops. The user asked to reinforce this rule on 2026-05-25 after I ran a direct `git push` at their request ("commit push") — user permission does NOT bypass the delegation rule. Ad-hoc authorization is not a substitute for a formal handoff — @devops exists to ensure review of what goes to remote (checking the correct branch, leaked secrets, secrets in diff, hooks, etc.).

**How to apply:**
- Operations **ALLOWED without handoff**: `git add`, `git commit`, `git status`, `git diff`, `git log`, `git branch`, `git checkout`, `git merge` (local), `git stash`.
- Operations **REQUIRING @devops handoff**: `git push`, `git push --force`, `gh pr create`, `gh pr merge`, `gh pr close`, `gh release`, any `--force` to remote, MCP add/remove/configure, CI/CD pipeline edits.
- If the user insists ("just push"), repeat the handoff — do not execute. The handoff is minimal overhead (1 skill invocation).

In the kit, the push/PR gate is also physical: `git push` / `gh pr create` / `gh pr merge` are set to `ask` in `.claude/settings.json` (the harness prompts for confirmation). There is no `agent-authority.md`/`agent-handoff.md` here — the rule applies as "stop and confirm".
