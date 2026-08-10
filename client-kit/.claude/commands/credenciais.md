---
description: Requests an integration's keys/tokens via a .txt file you fill in, then Nova creates the credential in n8n.
argument-hint: "[service, e.g.: zapi | openai | nuvemshop]"
---

# 🔑 /credenciais — secure key intake

To integrate a service (Z-API, OpenAI, etc.) n8n needs its keys. You **never** paste a key in the chat — you fill in a local `.txt` file, and Nova creates the credential in n8n for you.

## Flow (Nova follows this)

1. **Generate the template.** For the requested service (`$ARGUMENTS`), discover the credential fields via `mcp__n8n-api__n8n_get_credential_schema` and write `credenciais/<service>.txt` with:
   - one `FIELD: ` line per field (blank, for the user to fill in);
   - a `# How to obtain:` block with step-by-step instructions **at the language level from `preferencias.json`**.
   ```
   # Credential: <service>  — fill in the value to the right of each FIELD and tell me "ready".
   API_KEY:
   BASE_URL:
   # How to obtain: ...
   ```
2. **Ask for the fill-in.** Say: *"Open `credenciais/<service>.txt`, paste the values after the `:` and tell me **ready**."* Wait.
3. **Read + create.** When the user says ready, read the `.txt`, build the data according to the schema, and create via `mcp__n8n-api__n8n_create_credential` (gate `ask` — show what will be created).
4. **Clear the secret.** Erase the **values** from the `.txt` (keep the labels) or move it to `credenciais/_done/<service>.txt`. Confirm: *"Credential `<service>` created in n8n; I erased the value from the file."*

## Rules
- `credenciais/` is **gitignored** — never commit, never leaves the user's machine.
- Never ask the user to paste the key in the chat. Never log the value.
- If a field is missing, ask only for the missing field (do not start over).
