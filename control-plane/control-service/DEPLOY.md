# Deploying control-service (Railway → <YOUR-DOMAIN>)

Next.js app (App Router). **Built via Dockerfile at the repo root** (`/Dockerfile`), because
control-service imports `control-plane/provisioner` + `control-plane/onboarding` (build) and uses
`client-kit/` (runtime) — the build context requires the full monorepo. `.railwayignore` uploads only
`control-plane/` + `client-kit/` + `Dockerfile`. **Service Root Directory = empty** (repo root).

## ✅ Already provisioned (2026-06-18)

| Resource | ID / value |
|---|---|
| Project | `equipe-invisivel` · `<PROJECT-ID>` (operator workspace) |
| Postgres | service `Postgres` · `<POSTGRES-SERVICE-ID>` (schema migrated + validated E2E) |
| App | service `control-service` · `<APP-SERVICE-ID>` · **running** |
| URL | `https://<your-service>.up.railway.app` |
| Env vars set | `DATABASE_URL` (Postgres ref), `MASTER_SECRET`, `LICENSE_WORKER_URL`, `LICENSE_WORKER_SECRET` |

**Still missing (manual):** `HUBLA_WEBHOOK_TOKEN` (hub.la dashboard, step 5), `N8N_OWNER_EMAIL_DOMAIN`, `SMOKE_TESTED=1` (only after a real smoke test), custom domain `<YOUR-DOMAIN>`, and the hub.la webhook.

Redeploy: `railway up --service control-service --detach` (from the repo root).

## 1. Railway — project + Postgres

1. Create a Railway project (or use an existing one) and add a **PostgreSQL** service.
2. Create a service from this repo, **Root Directory = `control-plane/control-service`**.
   - Build: Nixpacks detects Next.js (`npm install && npm run build`).
   - Start: `npm run start` (already in `railway.json`).

## 2. Environment variables (service)

| Var | Value |
|-----|-------|
| `DATABASE_URL` | reference to the project's Postgres (Railway injects) |
| `MASTER_SECRET` | **32+ random bytes** — `openssl rand -base64 32`. Derives the `update_token` per buyer; **if changed, all existing update_tokens are invalidated.** |
| `HUBLA_WEBHOOK_TOKEN` | token generated in the hub.la dashboard (step 5) — compared against the `x-hubla-token` header |
| `N8N_OWNER_EMAIL_DOMAIN` | email-worker domain (e.g. `<YOUR-DOMAIN>`) — used in the owner-setup of the provisioned n8n |
| `LICENSE_WORKER_URL` / `LICENSE_WORKER_SECRET` | from the Cloudflare email-worker (license key capture) |
| `SMOKE_TESTED` | **leave unset until validated** — real provisioning is blocked without a smoke test (guard in `railway-provision.mjs`). Set to `1` only after a real test against a test Railway account. |
| `REQUIRE_PURCHASE` | `1` = requires a registered buyer in the `buyers` table (paid instance); absent or `0` = free mode, any user can provision without a purchase gate |

## 3. Database migration

With `DATABASE_URL` pointing to the real Postgres, run **once**:
```bash
npm run migrate    # applies migrations/001_init.sql (idempotent)
```
(Railway: `railway run npm run migrate`, or a one-off shell in the service.)

## 4. Domain

Point **`<YOUR-DOMAIN>`** to the service (Railway → Settings → Networking → Custom Domain → create CNAME in DNS).

## 5. hub.la webhook (Product 1 — entry point)

In the **producer** dashboard on hub.la: **Integrations → Webhooks → Enable** (generates the token → paste it into `HUBLA_WEBHOOK_TOKEN`), then **Add rule**:
- **URL:** `https://<YOUR-DOMAIN>/api/webhook/hubla`
- **Events:** `customer.member_added`, `customer.member_removed` (required) + `invoice.payment_succeeded`, `subscription.deactivated`, `invoice.refunded`, `invoice.payment_failed`.
- Confirm the rule is on **v2.0.0**.
- ⚠️ Get hub.la's **IP list** from support if you want to allowlist at the proxy level (optional — the `x-hubla-token` already authenticates).

## 6. E2E Smoke test (validation only counts as real E2E)

1. **Webhook:** make a test purchase on hub.la → confirm a `buyers` row with `status=whitelisted` (capture the real `type`/`status` values from the first event).
2. **Dashboard:** open `<YOUR-DOMAIN>`, fill in email (from the test) + name + test Railway Account Token → follow the stepper → download the kit.
3. **Update:** `node publish-update.mjs --version 2026-07 --changelog "test"` → in the kit, `/update-kit` → confirm you receive the manifest.
4. Only then set `SMOKE_TESTED=1` to enable real provisioning.

## Notes
- `node_modules`/`.next`/`.env` are gitignored — Railway builds from scratch.
- `_staging/kits/` (generated zips) is ephemeral in the container; the download is one-time (in-memory). At scale, move to R2/KV.
- The buyer's Railway token **is never persisted** — it lives only in the provision-job closure.
