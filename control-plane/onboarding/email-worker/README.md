# email-worker — n8n license key capture

When the provisioner calls `POST /rest/license/enterprise/community-registered`, n8n sends an
email (from `hello@info.n8n.io`) with the **license activation key** to the instance owner email
(`<slug>-<rand>@<YOUR-DOMAIN>`). This Worker receives that email via **Cloudflare Email Routing**,
extracts the key, and stores it in KV. The provisioner polls `/key` and activates the license.

## ⚠️ Before anything else: choosing a domain

The catch-all `*@<domain>` **intercepts ALL email for that domain** and delivers it to the Worker (which does NOT
forward). So **dedicate a domain only for capture** — one you do NOT use for real email.
If you have more than one domain: keep one for branding/email and use the other only here.
(Recommended: capture on a dedicated domain, keep your main domain free.)

The chosen domain goes in **2 places**: the Email Routing catch-all rule AND the `N8N_OWNER_EMAIL_DOMAIN`
env var of the provisioner (so n8n creates the owner on that domain).

## ✅ Status (2026-06-17) — already done (me)

Deployed on the Cloudflare account that hosts the capture domain.

- KV `equipe_invisivel_email_keys` (`4982f3dc…`) on the correct account, bound in `wrangler.jsonc`.
- Worker **deployed** with custom domain: **`https://ei-license.<YOUR-DOMAIN>`** (live: auth→401/404 ok).
- `READ_SECRET` set; provisioner ready in `control-plane/.env` (gitignored, 3 env vars).

**Pending (dashboard only, depends on you):** Email Routing is already **Enabled** on the capture domain;
the **catch-all** rule is still missing (Routing rules tab) → *Send to a Worker* → `equipe-invisivel-email-license`
(it now appears in the dropdown, since it is on the correct account).

## Step-by-step (reference / reproduction)

**0. Domain on Cloudflare**
   - The capture domain must be on your Cloudflare account (nameservers pointing to CF).

**1. KV namespace**
```bash
cd control-plane/onboarding/email-worker
wrangler kv namespace create email_license_keys
# paste the returned "id" into wrangler.jsonc (id field)
```

**2. Read secret** (used by the provisioner to read /key)
```bash
openssl rand -hex 24            # generate and save this value
wrangler secret put READ_SECRET # paste the value above
```

**3. Deploy the worker**
```bash
wrangler deploy
# note the URL: https://equipe-invisivel-email-license.<subdomain>.workers.dev
```

**4. Email Routing (Cloudflare dashboard → your capture domain → Email)**
   - Enable **Email Routing** and add the MX records it requests (route1/2/3.mx.cloudflare.net).
   - Create the **catch-all** rule: `*@<your-domain>` → **Send to Worker** → `equipe-invisivel-email-license`.
   - Status should show "enabled".

**5. Connect to the provisioner** (env vars when running `railway-provision.mjs`)
```bash
export LICENSE_WORKER_URL="https://equipe-invisivel-email-license.<subdomain>.workers.dev"
export LICENSE_WORKER_SECRET="<the READ_SECRET from step 2>"
export N8N_OWNER_EMAIL_DOMAIN="<your-capture-domain>"   # e.g. <YOUR-DOMAIN>
```
Without these 3 env vars, the license is only **registered** (not activated) — the instance works the same
(community license is non-fatal).

**6. End-to-end test** (quick, no n8n provisioning needed)
```bash
# send a test email to the domain and check if the worker captured it:
curl -s -H "x-api-key: $LICENSE_WORKER_SECRET" \
  "$LICENSE_WORKER_URL/key?addr=test@<your-domain>"
# 404 = nothing arrived yet; send an email to test@<your-domain> and retry → should return JSON with the content.
```

## Contract

| Endpoint | Auth | Response |
|---|---|---|
| `GET /key?addr=<email>` | header `x-api-key: <READ_SECRET>` | `{to, from, license_key, received_at, raw_snippet}` or 404 |
