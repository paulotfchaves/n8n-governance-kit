# n8n-governance-kit — development guide

A product that provisions a non-technical user's own n8n instance on Railway and delivers a ready-to-use
Claude Code kit: a governed `/n8n-ops` agent + knowledge base + tech-search. Extracted from
private reference repos (client A — n8n-ops; client B — provisioning). **These two repos are for REFERENCE ONLY —
do NOT modify either of them.**

## Architecture (2 parts)

- **`control-plane/`** — what the operator runs:
  - `provisioner/railway-provision.mjs` — Railway create-path + `setupN8nInstance` (owner + API key + MCP token + community license).
  - `provisioner/wire-kit.mjs` — injects the 3 tokens into `settings.local.json`.
  - `provisioner/import-template.mjs` — creates credentials + imports workflows with ID-remap (`{{CRED:}}`/`{{WF:}}` placeholders).
  - `onboarding/email-worker/` — Cloudflare Worker that captures the n8n license key (deploy via wrangler).
  - `templates-catalog/isaque-v1/` — 18 sanitized Isaque workflows + `manifest.yaml` + `IMPORT-SPEC.md` + `INSTALL.md`.
- **`client-kit/`** — what the end user receives (zip): `.claude/` (slash `/n8n-ops`, settings, hooks, **skills/**: 6 n8n skills — mcp-tools-expert/workflow-patterns/validation/node-config/code-js/expression — + tech-search), `.mcp.json` (`N8N_TOKEN` + `N8N_MCP_TOKEN`), `knowledge/`, `memory/`, `rules/`. **Zero AIOX in the client-kit.** The 6 n8n skills (n8n-mcp, permissive license) are bundle-OK — the product **does not sell the skills**, it sells the **1-click installation + the proprietary memories/hardening** around n8n-ops (the 0.8%).
- **`.claude/` (root)** — the **native DEV-agent Nova** (the operator's powerhouse), **without AIOX**: `commands/n8n-ops.md`
  (`/n8n-ops` runs directly in Claude Code) + `settings.json` (ask/deny gates) + `hooks/audit-n8n-mutation.sh`
  + `.mcp.json` at the root (n8n MCP via env `N8N_URL`/`N8N_TOKEN`/`N8N_MCP_TOKEN`; fill in `.claude/settings.local.json`).
  n8n-ops **does not belong to AIOX** — it runs independently here.
- **`squads/n8n-ops/`** — **reference only** (AIOX format, the source from which the native agent was distilled). NOT required;
  NOT included in the client-kit/zip. See `squads/n8n-ops/README.md`.

## Non-negotiable rules

1. **Secret gate before ANY push** (already leaked twice in per-folder gates): run a
   `git grep -lE` across the entire repo for sensitive patterns — instance/credential/token IDs, Z-API store ids, Nuvemshop store id,
   private instance host, tenant phone numbers, `sk-…`/JWT `eyJ…` keys — and require **0** matches. (The literal values
   live in a gitignored file, NEVER in this doc.)
2. **`_raw/` and `_staging/` are gitignored** — they contain live Z-API credentials from the client + test keys. NEVER version these.
3. **`control-plane/.env` is gitignored** (LICENSE_WORKER_SECRET etc). Only `.env.example` goes to git.
4. **`git push` / `gh` = @devops** (or explicit confirmation). Local commits are fine.
5. **Validation only counts as real E2E** — `--dry-run` and self-reports give false positives (see the email-worker extraction bugs).

## Tests (run before committing)

```bash
npm install --prefix control-plane/control-service  # required on a fresh clone
npm test
```

The runner (`scripts/run-tests.mjs`) automatically discovers all test files via `git ls-files`
(pattern `test-*.mjs`). There is no fixed list — any new test file tracked by git joins the
suite without editing the runner. Tests that require an unavailable external resource (e.g. `TEST_DATABASE_URL`
for database cases) appear as **SKIPPED** with the reason in the summary; they are never silenced or
counted as success. The summary prints the assertion count per file and a grand total.

## Status

Full pipeline built and validated E2E (2026-06-17) against real Railway/n8n/Cloudflare. Full E2E
re-validated 2026-08-10 including owner-swap, MCP token post-swap, and the 64/65 password boundary (see
`.superpowers/sdd/progress.md`). "Smoke Test" instance: no longer exists in any workspace (verified
2026-08-10 via account token — resolved). Pending: functional smoke (real client keys); CF topology at scale.
n8n public API pitfalls (owner-setup, credential allOf schemas) in global KB `~/.claude/knowledge-base/platforms/n8n.yaml`.
