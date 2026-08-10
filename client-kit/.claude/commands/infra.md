---
description: Provisions extra services (Postgres, Redis, worker) on YOUR Railway account when an automation needs them.
argument-hint: "[what the automation needs, e.g.: a Postgres database]"
---

# 🏗️ /infra — extra infrastructure on your Railway (on demand)

When one of your automations needs something **beyond n8n** (a Postgres database to store data, a Redis queue, a worker), Nova can create that service on **your own Railway account** — without you opening Railway.

## Flow (Nova follows this)

1. **Understand the need.** Confirm what the automation requires and why (e.g. "store order history" → Postgres). Do not create infrastructure blindly.
2. **Railway token via `/credenciais`.** Nova **does not store** your token. When needed, she requests the **Account Token** from Railway via `/credenciais railway` (you paste it locally, never in the chat). Get it at `railway.com/account/tokens`.
3. **Present the plan (🔴 approval gate).** Before creating: show **what** will be created, **where** (which Railway project), and the **estimated monthly cost**. Wait for a "yes".
4. **Create + record.** Provision the service, return the connection details, and log in the audit log what was created (so you know what exists and what it costs).
5. **Connect to n8n.** Create the corresponding credential in n8n (`/credenciais`) so the automation can use the new service.

## Rules
- Creating/modifying a service on Railway is a **sensitive operation** (🔴): always present the effect + cost + confirm.
- The Railway token lives only on your machine (same boundary as n8n tokens) — never persisted.
- This is **your day-to-day infrastructure** (what your automations need). Do not confuse it with the n8n-governance-kit infrastructure.
