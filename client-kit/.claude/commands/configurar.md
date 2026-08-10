---
description: Configures how Nova communicates with you (language level + autonomy). Run once, before operating n8n.
---

# ⚙️ /configurar — tune Nova to your style

You will fill in `preferencias.json` (both Claude **and** Codex read it before acting). Takes 30 seconds.

## Steps

1. Read `preferencias.json`. If `preenchido` is already `true`, report what is configured and ask whether the user wants to **reconfigure** or **keep**. If they want to keep it, stop.

2. Ask the 3 questions below in a single message (use the **AskUserQuestion** tool if available; otherwise ask in plain text and accept a free-form answer):

   **a) Language level** (`nivel_linguagem`):
   - `extremo` — "Complete beginner: explain everything by analogy, never show raw IDs/expressions/code without translating."
   - `nocao` — "Some background: can use terms like 'workflow', 'webhook', but explain the rest."
   - `tecnico` — "Understands API/token/JSON: be direct, show IDs and expressions."

   **b) Autonomy** (`autonomia`):
   - `pergunta_sempre` — "Ask me at each step before acting."
   - `equilibrado` — "Act on what is safe/reversible, confirm what changes production."
   - `age_sozinha` — "Be proactive; only stop when the harness requires it (mutation/delete)."

   **c) Business name** (`nome_negocio`): free text (e.g. "Ana's Shop").

3. Write `preferencias.json` with the answers and **`"preenchido": true`** (keep `idioma: "pt-BR"`). Confirm: "Done — I will now speak at **{level}** level and act in **{autonomy}** mode."

## Important

- `autonomia` only changes **how much Nova speaks/acts on its own** — it **never** bypasses the harness security gates (`ask` on mutation, `deny` on delete). Security is physical, not a preference.
- While `preenchido` is `false`, the `preferencias-gate.sh` hook **blocks n8n mutations** (read-only access remains open). That is why `/configurar` comes first.
