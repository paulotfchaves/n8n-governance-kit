---
name: reference_zapi_secret_topology
description: Where the 3 Z-API secrets live across n8n workflows and what must change to swap instances
metadata: 
  node_type: memory
  type: reference
  originSessionId: 6ed63a18-e1f6-4651-9bd7-2bdc3af98989
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---

Z-API has 3 secrets per instance: `instance` + `token` (URL path) + `Client-Token` (header). See [[reference_n8n_known_pitfalls_isaque_v2]]. **Instance cutover done 2026-06-11:** old `{{REDACTED}}` → new `{{REDACTED}}`; Client-Token credential `{{CREDENTIAL_ID}}` (couldn't be updated — n8n API has no credential UPDATE, only create/delete) was replaced by new cred `{{CREDENTIAL_ID}}` and repointed in the 7 nodes. Swap was in-place across 23 non-archived workflows (centralization deferred to a later step). New instance = same WhatsApp number `{{TENANT_PHONE}}`, same Business tag IDs (21 Suporte/22 Em Atendimento/23 Aguardando), inbound webhook already pointed at `/webhook/{{CLIENT}}-suporte` — so no tag/number/webhook breakage. E2E: send-text 200.

**Scan-completeness lesson:** a `z-api.io`-in-`.parameters` scan MISSES workflows that hold secrets only in `pinData` or reference the credential by ID alone. The first pass found 21; a full-object grep for the 3 secret strings + the credential ID found 25 (4 extra: 3 active with pinData-only refs + 1 archived). Always sweep the whole workflow object (incl. pinData) for ALL secret strings + the credential id, not just node params. Also: n8n public-API PUT preserves existing `pinData` if you don't resend it — include swapped pinData in the body to fully purge old values.

They are NOT in one place — 5 storage mechanisms across **23 workflows** (18 active):
1. **Credential** `{{CREDENTIAL_ID}}` (httpHeaderAuth) — Client-Token only. Used by 7 Isaque send/alert HTTP nodes.
2. **HTTP URL hardcode** — instance/token in URL path of all Isaque send nodes (Helper `{{WORKFLOW_ID}}`, Send Product Image `{{WORKFLOW_ID}}`+`{{WORKFLOW_ID}}`, Contact `{{WORKFLOW_ID}}`, Location `{{WORKFLOW_ID}}`, Health Monitor `{{WORKFLOW_ID}}`, TEST helper `{{WORKFLOW_ID}}`).
3. **Client-Token inline in header** (no cred) — Tag/Alert HTTP nodes: V2 Handoff `{{WORKFLOW_ID}}`, TEST Handoff `{{WORKFLOW_ID}}`, Monitors `{{WORKFLOW_ID}}`/`{{WORKFLOW_ID}}`, SDR test `{{WORKFLOW_ID}}`.
4. **Code nodes (JS fetch)** embed all 3 — Verify Support Tag (`{{WORKFLOW_ID}}`/`{{WORKFLOW_ID}}`), Reconcile Tags `{{WORKFLOW_ID}}`, Remove All Tags `{{WORKFLOW_ID}}`.
5. **Set nodes `credentials-whats`/`credentials-whats1`** (legacy AIA/SDR family) keys `zapi-instance-url`+`zapi-client-token` — `{{WORKFLOW_ID}}`, `{{WORKFLOW_ID}}`, `{{WORKFLOW_ID}}`, `{{WORKFLOW_ID}}`, `{{WORKFLOW_ID}}`, `{{WORKFLOW_ID}}`(off), `{{WORKFLOW_ID}}`(off).

n8n **Variables disabled by license** (GET /variables → 403) so secrets can't live there — credential or hardcode only. Cutover also needs: repoint Z-API dashboard webhooks to `[Isaque] V2 Inbound` (mind fromMe loop), and recreate WhatsApp Business support tags (hardcoded tag IDs break on fresh account). Map built 2026-06-11 via full 68-wf dump scan.
