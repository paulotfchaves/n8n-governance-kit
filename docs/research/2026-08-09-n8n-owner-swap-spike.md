# Spike: does the n8n internal API allow swapping the owner's email and password?

**Date:** 2026-08-09
**n8n tested:** `n8nio/n8n:latest` → `docker exec n8n-spike n8n --version` = **2.33.7**
**Environment:** local Docker container (`n8n-spike`), without touching Railway.
**Script:** `control-plane/provisioner/spike-owner-swap.mjs` — corrected post-review (cookie rotation between calls, `GET /rest/login` route instead of `GET /rest/me`, and an explicit verdict block with the 4 spike criteria).

**Note:** the script was corrected after the task review — the original version, verbatim as per the brief, had a bug where it did not rotate the cookie, which produced 3 false `FAIL`s. The output recorded below in "What ran" is from the corrected version; see the internal session execution log for the correction detail.

## Verdict

**VIABLE** — it is possible to swap the owner's email and password via the n8n 2.33.7 internal API, and the API key minted before the swap remains valid afterwards. The exact signature that worked is in the "Confirmed request shapes" section below.

There is one important design caveat (does not block the plan, but affects the `swapOwnerIdentity` signature in Task 6): **n8n rotates the session cookie (`n8n-auth`) on every successful mutation to `/rest/me` or `/rest/me/password`** — the JWT has a `hash` claim derived from the user's data, and any PATCH to `/me` changes that hash and invalidates previous cookies. This means that the email swap and the password swap **cannot reuse the same static cookie**: each call must capture the `Set-Cookie` from the previous response and use it in the next.

## What ran — output of the corrected script version (post-review)

The original script (the "verbatim as per the brief" cited above) had a bug: it captured the rotated `Set-Cookie` from each response in `rest()`, but the caller never reassigned that value to subsequent calls — all reused the static cookie from `owner/setup`. This produced 3 false `FAIL`s (full diagnosis in the "Root cause investigation" section below). The script was corrected: explicit cookie rotation between calls, `GET /rest/login` instead of the nonexistent `GET /rest/me` route, and an explicit verdict block for the 4 spike criteria.

Running `node control-plane/provisioner/spike-owner-swap.mjs http://localhost:5678` (corrected version) against a fresh `n8n-spike` Docker container (`n8nio/n8n`, version confirmed as `2.33.7` via `docker exec n8n-spike n8n --version`):

```
OK  owner/setup → HTTP 200 {"data":{"createdAt":"2026-08-10T01:21:05.863Z","id":"1d759ca0-3dca-4294-9395-df118917a39f","email":"alias-abc123@example.invalid",...}}
OK  api-keys (before swap) → HTTP 200 {"data":{"updatedAt":"2026-08-10T01:21:15.434Z",...,"rawApiKey":"eyJhbGci...FQrM",...}}
OK  PATCH /me (email + currentPassword) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
OK  PATCH /me (email without currentPassword) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
    ↑ This 200 is a no-op: the email was already at the target value after the previous call (with currentPassword). It does not demonstrate that the field is optional — the proof is in the isolated probe (see "Confirmed request shapes" section below).
OK  PATCH /me/password → HTTP 200 {"data":{"success":true}}
OK  GET /login (who am I, after) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
OK  POST /login (new credentials) → HTTP 200 {"data":{...,"email":"cliente-real@example.com",...}}
OK  api-key survived → HTTP 200
```

(Bodies truncated to 300 characters — this is the script itself doing `JSON.stringify(r.j).slice(0, 300)` in `rec()`, not an edit to this document.)

Verdict printed by the script itself:

```
--- VERDICT ---
✅ email swap returns 2xx
✅ password swap returns 2xx
✅ login with NEW email and password returns 2xx
✅ API key minted BEFORE the swap still authenticates at /api/v1/workflows

🎉 VIABLE — all 4 criteria passed
```

`process.exit(0)`. All 4 spike criteria pass. The script also prints a `--- SUMMARY ---` with the full untruncated structured JSON (includes the complete `globalScopes` lists for each user, ~700 lines) — **omitted here due to size**; running the script reproduces that dump.

The `FAIL`s from the previous run (password swap 401, `GET /me` 404, new login 401) were artifacts of the script's cookie bug — not an API limitation. The investigation below, done with manual `curl -v` against the same container during the review, revealed the root cause and guided the correction.

## Root cause investigation (root cause of the FAILs)

The literal brief script reuses the **same cookie** (`su.cookie`, captured at `owner/setup`) for all subsequent calls. It reads `setCookie` from each response in `rest()`, but **discards** that value — it never reassigns it to the `cookie` variable used in subsequent calls.

Manual investigation with `curl -v` against the same container confirmed:

1. **`PATCH /rest/me` (email swap) returns a new `Set-Cookie` in the response**, even on 200 OK:
   ```
   < HTTP/1.1 200 OK
   < Set-Cookie: n8n-auth=eyJhbGci...hash":"eCyD1y23WF"...; HttpOnly; Secure; SameSite=Lax
   ```
   The old cookie (from the `owner/setup` session) becomes invalid from that point — which is why the 2nd call `PATCH /me (email without currentPassword)`, which reuses the old cookie, receives `401 Unauthorized`.

2. Login with the new email + the **old password** (`cliente-real@example.com` / `A9spikeSeed01z`) works (`200`), confirming that the email swap actually persisted — it was the cookie that went stale, not the email change:
   ```
   POST /rest/login {"emailOrLdapLoginId":"cliente-real@example.com","password":"A9spikeSeed01z"} → 200
   ```

3. Using the **fresh** cookie from this new session, `PATCH /rest/me/password` with `{ currentPassword: "A9spikeSeed01z", newPassword: "Escolhida99" }` returns **200**:
   ```json
   {"data":{"success":true}}
   ```
   And **also** rotates the cookie again (same `Set-Cookie` pattern).

4. Login with new email + **new password** (`cliente-real@example.com` / `Escolhida99`) → **200**. Login with the old password → **401** (expected, confirms the password really changed).

5. `GET /rest/me` returns **404 always**, regardless of authentication — that route does not exist in n8n 2.33.7 (`Cannot GET /rest/me`). The correct "who am I" route is `GET /rest/login`, which with a valid cookie returns 200 with the current user's data. The `FAIL GET /me (after) → 404` in the literal script is a route name error in the brief, not an authorization failure.

6. The API key minted before any swap (`X-N8N-API-KEY`, audience `public-api`) kept authenticating at `GET /api/v1/workflows?limit=1` (**200**) at **all** stages — before the email swap, after the email swap, and after the password swap. The API key is not affected by the session cookie rotation (it lives in its own JWT, signed by `sub`/`aud`, without the session `hash` claim).

## Confirmed request shapes (source of truth for Task 6)

**Email swap** — `PATCH /rest/me`
```
Cookie: <current session cookie — from owner/setup or a recent login>
Content-Type: application/json

{
  "email": "<new email>",
  "firstName": "Admin",
  "lastName": "Loja",
  "currentPassword": "<current password>"
}
```
→ `200 OK`. **`currentPassword` is required** — confirmed by an isolated probe (`control-plane/provisioner/probe-currentpassword-me.mjs`, see session execution log section "Fix 2") that controlled the two variables that previous runs of this spike did not isolate: cookie always freshly rotated (never reused from an older call) and target email always genuinely different from the account's current email (never a no-op). With those controls, `PATCH /rest/me` without `currentPassword` returns **`400 Bad Request`** with `{"code":400,"message":"Current password is required to change email"}` — reproduced in 2 independent runs against fresh n8n 2.33.7 instances. (Note: previous runs of this spike recorded a `401` for this variant, but due to a stale cookie, not the absence of the field — see investigation above; the `400` measured by the isolated probe is the real evidence of the field's behavior.) The successful response carries a **new `Set-Cookie`** that must replace the previous cookie in subsequent calls.

**Password swap** — `PATCH /rest/me/password`
```
Cookie: <ROTATED cookie returned by the email swap call>
Content-Type: application/json

{
  "currentPassword": "<password still valid at the time of this call>",
  "newPassword": "<new password>"
}
```
→ `200 OK`, body `{"data":{"success":true}}`. Also rotates the cookie again.

**Login confirmation** — `POST /rest/login`
```
{ "emailOrLdapLoginId": "<new email>", "password": "<new password>" }
```
→ `200 OK` with the new credentials; `401` with the old ones.

**API key** — survives the entire swap. The key created before the swap keeps working at `GET /api/v1/workflows` with `X-N8N-API-KEY` at all tested stages.

## Implication for the Task 6 signature

The signature proposed in the plan, `swapOwnerIdentity(n8nUrl, cookie, { currentPassword, newEmail, newPassword })`, assumes a single static cookie — this **does not** work reliably because each PATCH rotates the cookie. The real implementation must:

1. Do `PATCH /me` with the received cookie, capture the `Set-Cookie` from the response.
2. Use that **new** cookie (not the original) in the `PATCH /me/password` call.
3. Optionally confirm with `POST /login` using the new credentials (cookie not needed).
4. The public API key, if already minted, does not need to be re-issued.

This is a design note for whoever implements Task 6 — not a viability blocker.

The proposed signature already **sends** `currentPassword` in `PATCH /rest/me` — the variant this spike proves returns `200 OK`. The finding that `currentPassword` is required (400 without it) does not change anything in the Task 6 implementation; it only corrects a statement in this note that had not previously been tested in isolation.

## Files

- `control-plane/provisioner/spike-owner-swap.mjs` — spike script, corrected post-review (cookie rotation, `GET /rest/login` route, explicit verdict). See internal session execution log.
- `control-plane/provisioner/probe-currentpassword-me.mjs` — isolated post-re-review probe that resolves whether `currentPassword` is required in `PATCH /rest/me`. See internal session execution log section "Fix 2".
- This file.
