# onboarding — kit-builder + email-worker

O gate/servidor de onboarding (implementação legada em Node HTTP puro, com allowlist em arquivo)
foi removido. O produto é servido hoje por `control-plane/control-service/` (Next.js, gate por
banco). Esta pasta guarda o que ainda é usado por esse caminho:

- **`kit-builder.mjs`** — monta o `client-kit` configurado (tokens injetados) e zipa para download.
  Importado por `control-plane/control-service/lib/provision-job.mjs`.
- **`email-worker/`** — Cloudflare Worker que captura a license key do n8n via Email Routing.
  Deploy via `wrangler` — ver `email-worker/README.md`.
