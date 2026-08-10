# onboarding — kit-builder + email-worker

The legacy onboarding gate/server (implemented in plain Node HTTP with a file-based allowlist)
has been removed. The product is now served by `control-plane/control-service/` (Next.js, database-backed gate).
This folder holds what is still used in that path:

- **`kit-builder.mjs`** — assembles the configured `client-kit` (tokens injected) and zips it for download.
  Imported by `control-plane/control-service/lib/provision-job.mjs`.
- **`email-worker/`** — Cloudflare Worker that captures the n8n license key via Email Routing.
  Deploy via `wrangler` — see `email-worker/README.md`.
