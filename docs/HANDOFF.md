# Handoff — n8n-governance-kit (2026-06-19)

## TL;DR
The **entire system is built, deployed, and live** on Railway (`<YOUR-DOMAIN>`). Real provisioning works end-to-end (n8n + license + kit). **Session 2026-06-19:** complete panel redesign ("obsidian" poly-block UI) + logo + Railway token visual guide + user-friendly error messages + n8n credentials on the final screen — all committed/pushed/**deployed live** (branch `feat/control-service-impl`, HEAD `d922c83`). Both PRs remain open (not merged).

## What it is
Provisions, for a **non-technical user**, their own n8n on Railway + delivers a governed **client-kit** for Claude Code/Codex (the `/n8n-ops` agent). 3 products: (1) kit + auto-provisioned n8n, (2) monthly update, (3) limit per subscription. Domain: `<YOUR-DOMAIN>`. Entry via hub.la webhook.

## Status by component

### Client-kit — `client-kit/` (PR #1, branch `feat/n8n-governance-kit-control-service`)
Waves A–D: physical gates (`settings.json` ask/deny + hooks), security (.gitignore protects token), commands `/configurar` · `/credenciais` · `/promover` (isolated flow) · `/integrar-api` · `/infra` · `/atualizar-equipe` · `/aprender` · `/n8n-backup|health|failures`, `preferencias.json` (language gate), memory + **auto-learning** (capture-failure → `/aprender` → `memory/learned/`). AIOX-free.

### Control-service — `control-plane/control-service/` (PR #2, branch `feat/control-service-impl`, stacked on PR #1)
Next.js 14 (App Router). Plans 1–4 + Product 2:
- **lib/**: db, identity (ULID+HKDF), hubla-webhook, provision-state (phases), buyers, provision-requests, limits, handlers (route logic), provision-runner (engine), provision-job (bg wiring), downloads (one-time), updates (publish).
- **app/api/**: `/webhook/hubla` · `/solicitar` · `/provision` · `/status/[id]` · `/atualizar` · `/download/[token]`.
- **app/page.js**: stepper panel (form → phases → download), **monochrome obsidian UI** (poly-block) + `GuideModal` (token guide) + `classifyError` (user-friendly errors) + n8n credentials block. `app/globals.css` (design system), `app/icon.svg` (favicon = isometric cube logo), `public/logo.svg`, `public/guide/*.png` (token screenshots).
- **migrations/**: `001_init.sql` + `002_n8n_owner_creds.sql` (columns `n8n_owner_email/password`).
- `publish-update.mjs` (CLI to populate `updates_registry`).

## Deploy — LIVE
- **Railway project** `n8n-governance-kit` (`<PROJECT-ID>`), operator workspace (`<WORKSPACE-ID>`), production env (`<ENV-ID>`).
- **Postgres** (`<POSTGRES-SERVICE-ID>`): schema migrated + **validated E2E** (all integration tests green against real Postgres).
- **App `control-service`** (`<APP-SERVICE-ID>`): `https://<your-service>.up.railway.app` + custom **`<YOUR-DOMAIN>`** (DNS OK).
- **Build via Dockerfile at ROOT** (`/Dockerfile`) — NOT Nixpacks: control-service imports `control-plane/provisioner`+`onboarding` (build) and uses `client-kit/` (runtime), so the build context needs the monorepo. `.railwayignore` uploads only `control-plane/`+`client-kit/`+`Dockerfile`. **Service Root Directory = empty**.
- **Envs set:** `DATABASE_URL` (Postgres ref), `MASTER_SECRET` (DO NOT change — invalidates update_tokens), `LICENSE_WORKER_URL/SECRET`, `N8N_OWNER_EMAIL_DOMAIN=<YOUR-DOMAIN>`, `SMOKE_TESTED=1`.
- **Whitelist:** `<OPERATOR-EMAIL>` inserted into `buyers` (status=whitelisted) for smoke testing.
- Railway CLI authenticated as **<OPERATOR-EMAIL>**.

## E2E Validation (real smoke PASSED)
Real provision (operator test account, test token) → Railway project + n8n queue + domain + env + owner/api-key/mcp-token + **`license_activated:true`** (email-worker captured the key). Test project already deleted. **2 real bugs fixed:**
1. `setN8nEnv`: 10 `variableUpsert` (10 redeploys) → 1 `variableCollectionUpsert` (batch) — was "deployment rate limit exceeded".
2. `owner-setup` HTTP 404: added `waitForN8n` (poll `/healthz` 200×2) before owner-setup — n8n was restarting after the env redeploy.

## Session 2026-06-19 (UI + error UX + credentials) — LIVE
- **"Obsidian" redesign** of the panel (poly-block.com concept): pure black, Geist + Geist Mono, sharp-corner white buttons, 3D glass cube, "invisible" in hollow text, grain/vignette, monochrome stepper. **n8n-governance-kit Logo** = isometric cube (solid top visible + ghost body = the team that is not seen) in `app/icon.svg` (favicon) + `public/logo.svg`.
- **Token visual guide** (`GuideModal`): step-by-step guide for non-technical users with 3 real Railway screenshots (`public/guide/`), CTA "open railway.com/account/tokens in a new tab", support buttons (WhatsApp **+44 7729 602404** with pre-filled message + Railway docs). Triggered below the token field. Responsive, closes on Esc/click-outside.
- **Real error on screen** (previously just "Something failed"): `classifyError` translates common Railway errors into user-friendly messages + CTA — trial/expired plan → "Activate plan on Railway"; project token → token guide; rate-limit → "wait 30s". + "Try again" (returns to form) + discreet technical detail. `/api/status` already returned `phases[].error`; it just needed to be displayed.
- **n8n credentials on final screen**: owner email + password (with COPY button) + recommendation to change in Settings→Users. The provisioner already generated `n8n_owner{email,password}` but nothing was persisted — connected the end: migration `002` (**applied to prod**) + `provision-job` writes on final UPDATE + `handleStatus` returns `n8n_owner`. **Only appears on NEW provisions** (old ones have NULL columns).
- Commits: `cd59b48` (UI+logo+guide) and `d922c83` (error+credentials). Deploy confirmed **functionally** (`/api/status` in prod returns the `n8n_owner` key).

## ⚠️ Critical finding — Railway requires ACTIVE PLAN
Railway **no longer has a usable free tier**: the trial expires and `projectCreate` (1st step of the `infra` phase) fails with **"Your trial has expired. Please select a plan to continue using Railway."** Confirmed E2E by testing real `projectCreate` via GraphQL with a valid account token (account without a plan). **Every customer needs a Railway account with an active plan (Hobby, requires credit card) BEFORE provisioning** — this must be explicit in the onboarding/guide, otherwise non-technical users will hit this error. Failure diagnostics are in `provisions.phases` (JSONB, `error` field) in Postgres — **NOT in runtime logs** (they disappear on every deploy). Query via `DATABASE_PUBLIC_URL` (proxy `thomas.proxy.rlwy.net:15855`) from the Postgres service: `railway variables --service Postgres --kv | grep DATABASE_PUBLIC_URL`.

## Next steps
- **Merge PRs #1 and #2** (owner's decision; `git push`/merge = @devops/confirmation).
- (Optional) re-run the **panel** to see the full UX through to kit download (creates a test n8n — delete afterwards).
- Minor follow-ups (see `.git/sdd/progress.md`): rate-limit/WAF on `/status` (enumeration via ULID); create/delete of `n8n-native` MCP not listed in kit's `settings.json` (names uncertain; default is already prompt).
- **BACKLOG — one-time n8n owner password clear**: today `n8n_owner_password` persists plaintext in `provisions` (migration 002) and is displayed on the final screen. Delete the password from the DB after the first access to the `ready` screen (or after kit download), mirroring the one-time `download_token` pattern.
- hub.la: the owner has already configured `HUBLA_WEBHOOK_TOKEN` in the hub.la panel.

## Useful commands
```bash
# control-service tests (db needs real TEST_DATABASE_URL)
cd control-plane/control-service && TEST_DATABASE_URL=<postgres-url> npm test
# redeploy (from repo ROOT)
railway up --service control-service --detach
# migrate on a real DATABASE_URL
railway run --service control-service npm run migrate   # or TEST_DATABASE_URL=... npm run migrate
# provisioner smoke (Account test token; LICENSE_WORKER_* from control-plane/.env)
export $(grep ^LICENSE_WORKER control-plane/.env | xargs)
RAILWAY_TOKEN=<account-token> N8N_OWNER_EMAIL_DOMAIN=<YOUR-DOMAIN> \
  node control-plane/provisioner/railway-provision.mjs --name "Smoke" --i-confirmed-smoke-tested
# build logs for a deployment
railway logs --build <deployment-id> --lines 80
```

## References
- Design: `docs/superpowers/specs/2026-06-17-equipe-invisivel-control-service-e-kit-governado-design.md`
- Plans: `docs/superpowers/plans/` · Deploy: `control-plane/control-service/DEPLOY.md` · Ledger: `.git/sdd/progress.md`

## Gotchas
- Deploy is via **Dockerfile at root** (not Nixpacks). Root Directory ISOLATES into subdir — that's why it failed; the Dockerfile with context=root fixes it.
- DB tests **SKIP** without `TEST_DATABASE_URL`.
- `timeout` does not exist in Mac zsh; local Docker Desktop froze (stuck daemon) — used real Railway Postgres to validate.
- **`git push`/`gh pr` are blocked** by the `enforce-git-push-authority.cjs` hook (Constitution Art. II). With explicit owner authorization, run with inline prefix `AIOX_ACTIVE_AGENT=devops git push ...` (acts as @devops).
- **Account token vs project token**: `me{workspaces}` only responds to account token (railway.com/account/tokens, *No workspace*); project token returns "Not Authorized" → provisioner refuses. But expired plan is a DIFFERENT error (valid token, account without plan).
- Everything committed on branches; nothing on `main` (merge is the owner's call).
