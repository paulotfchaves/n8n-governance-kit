# n8n-governance-kit

[![CI](https://github.com/paulotfchaves/n8n-governance-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/paulotfchaves/n8n-governance-kit/actions/workflows/ci.yml)

The CI enforces: full test suite (with a real Postgres database, zero skips tolerated) + a secret scanner that checks files, client markers, and git history on every push.

## ▶ Try it live

**[n8n.paulochaves.dev](https://n8n.paulochaves.dev)** — the free 1-click provisioner, running the exact code in this repo. Paste your own Railway account token and it deploys a governed n8n **into your own Railway account** (the token is never stored — there is a regression test asserting it never reaches the database), then hands you the ready-to-use kit.

You need a Railway account (a free or ~$5 plan is enough) to actually provision. Here is the whole flow — form to a live n8n plus the downloadable kit, recorded end-to-end on the live site:

![Ghost Team — 1-click n8n provisioning, form to live instance](docs/media/ghost-team-demo.gif)

> **n8n-governance-kit** — a team of agents that operates your n8n instance in the background.
> It packages a **governed** way to run n8n through AI agents (Claude Code first; Codex later)
> and provisions the infrastructure for a non-technical user.

## What it is (and what it is NOT)

This is not "yet another Railway + n8n template". The pipe (provisioning n8n) is a commodity.
The product is the **battle-tested operational knowledge** that keeps a non-technical user's workflow
from **breaking in production** — distilled from a real build (Isaque v2) and packaged as guard-rails
that the agent applies automatically. See `docs/pareto-ao-cubo.md` for the diagnostic that defines the scope.

## Two parts

```
control-plane/   → what YOU (the operator) run to provision a client
  provisioner/       generic Railway engine (n8n + postgres + redis)  — base: private reference repo
  onboarding/        kit-builder (assembles the client-kit) + email-worker (captures license key);
                     provisioning runs via control-service
  templates-catalog/ starter catalog; v1 = 1 golden (Isaque) + one documented slot

client-kit/      → what the end user receives in their provisioned n8n environment
  .mcp.json          native n8n MCP + n8n-api, zero-secret (env vars)
  .claude/           skills (6 n8n skills + tech-search), settings, commands, hooks
  knowledge/         curated and SANITIZED knowledge base (APIs, patterns, platforms, pitfalls)
  rules/             workflow creation governance (n8n-governance)
  memory/            18 empirical golden rules, sanitized

docs/            → architecture, Pareto diagnostic, sanitization protocol
_staging/        → gitignored scratch space (never commit secrets here)
```

## Guiding principle

> **0.8% produces 51%. The 0.8% is the scar, not the pipe.** — Curation > Volume.

---

## Tests

```bash
npm install --prefix control-plane/control-service  # required on a fresh clone — installs control-service dependencies
npm test
```

## For operators who fork and run their own provisioner

### Domain requirement (before installing anything)

Automatic capture of the community edition license key requires **a domain you own** with Cloudflare Email Routing and a catch-all rule `*@<YOUR-DOMAIN>` pointing to the capture Worker. This rule is created in the Cloudflare dashboard — there is no declarative binding in the repo; no `wrangler.jsonc` file creates it for you.

Without this domain, provisioning **still works**: n8n starts, the owner is created, API keys are minted, and the kit is delivered to the user. What does not happen is license activation — that phase reports `skipped` and `pollLicenseKey` spends ~150s trying before giving up.

Dedicate a domain exclusively for this purpose. The catch-all intercepts **all** email for that domain and delivers it only to the Worker, without forwarding — do not use a domain where you receive real email.

### Privacy — what the service does with third-party data

The user's Railway Account Token **is never persisted**: it lives in the job closure and dies with it. There is no column for it in any of the five tables. There is a regression test asserting this (`control-plane/control-service/test/test-provision-runner.mjs`, assertions "Railway token NEVER appears in identity", "token does not go to persistProvision", "token does not go to the kit").

`provision_requests` stores **email, project name, and user agent** for each attempt — IP is not collected (the column stores NULL). Purpose: the operator can see how many people are using the service and who showed interest. Retention: configurable via `REQUEST_RETENTION_DAYS` (default 30 days), with automatic purge.

In free mode, the admin email and password are chosen by the user and changed in n8n at the end. Once the swap is complete, no password is stored and the email is deleted from the `provisions` row immediately after completion. If the swap fails halfway through, the generated password is stored only to be displayed once on the final screen; the `CRED_RETENTION_HOURS` retention (default 72h) deletes the email and password afterwards.

Platform logs do not receive the email or the raw project name — only the slug and resource IDs.

The service **does not send email** and the provisioned instance **has no SMTP configured** — so it cannot send password recovery emails. That is why the password is chosen by the user.

### Position on the n8n license

The n8n community edition is distributed under the **Sustainable Use License** (fair-code) — it is **not** open source.

This provisioner creates the instance **in the client's own Railway account**, for **their own internal business use** — which the license permits.

Reselling n8n as a hosted service is not permitted by the license. If you plan to operate instances in your own account and charge for access, read the license first.

#### The license is registered under the alias — documented behavior

During provisioning, the n8n owner is created with an address generated on the operator's capture domain (e.g. `slug-abc123@<YOUR-DOMAIN>`), because that is how the license key is received automatically via the email worker.

At the end, the owner's email and password become those chosen by the user — the generated address no longer grants access to anything.

The community license remains registered under that generated address. Nothing running depends on this.

Anyone who wants the license under their own address can re-register it through the n8n dashboard: the instance, the database, and the server belong to the client.

### What the kit is, and what it is not

The kit is a **starting point**, not a managed dependency. Once provisioned, the instance belongs to the client and they evolve it with Claude Code. There is no automatic update mechanism, and there is no remote service the kit depends on.

## Credits & license

This project — the kit assembly, the governed memories and gates, and the auto-deploy system (freelancer mode, which provisions n8n on the client's own Railway account, and a free 1-click mode for people starting out on a free or ~$5 Railway plan) — is original work by **Paulo Chaves**, released under the **MIT License** (see [`LICENSE`](LICENSE)).

It builds on two third-party works, credited in full in [`NOTICE`](NOTICE):

- **[n8n-skills](https://github.com/czlonkowski/n8n-skills) by Romuald Członkowski** (MIT) — the six bundled `n8n-*` skills, optimized and extended here.
- **Synkra AIOS / AIOX framework** (BMad Code LLC / SynkraAI Inc., MIT) — the framework the kit is built on. The squad **format** under `squads/n8n-ops/` and the `tech-search` skill derive from it; the n8n-ops agent written in that format — its rules, gates, and governance design — is this project's own work. AIOS / AIOX and any "AIOS …" naming belong to Synkra, not to this project.
