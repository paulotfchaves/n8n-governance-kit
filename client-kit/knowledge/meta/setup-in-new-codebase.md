---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---
# Runbook: activating this KB in a new codebase

Estimated time: **3-5 minutes**. Reuses ~80 entries of validated learnings (Z-API, Nuvemshop, Correios, OpenAI gpt-5, n8n, prompt engineering, conversational UX, hallucination prevention, tool design, memory systems).

## Prerequisites

- `~/.claude/knowledge-base/` populated on this machine. Check:
  ```bash
  ls ~/.claude/knowledge-base/INDEX.md && echo "OK" || echo "MISSING"
  ```
  If MISSING, populate first (clone the KB repo OR copy from another machine). See the **Cross-machine sync** section at the end.

- Hook `~/.claude/hooks/kb-reminder.sh` installed and referenced in `~/.claude/settings.json` under `hooks.Stop`. Check:
  ```bash
  test -x ~/.claude/hooks/kb-reminder.sh && \
  jq -e '.hooks.Stop[].hooks[] | select(.command | contains("kb-reminder.sh"))' ~/.claude/settings.json \
  && echo "OK" || echo "MISSING — see meta/install-hook.md"
  ```

## Pre-check: is this codebase eligible?

The KB covers these domains. Check those that apply to the project:

- [ ] **n8n** (workflows, AI Agent LangChain, toolWorkflow, memory subnodes, expressions)
- [ ] **Z-API** (WhatsApp Brazilian provider — send-text, send-image, tags, webhook)
- [ ] **Nuvemshop / Tiendanube** (e-commerce API — products, orders, dimensions)
- [ ] **Correios** (Brazilian postal API — token cache, prazo/preço, SP free shipping)
- [ ] **OpenAI gpt-5** (especially via LangChain agent)
- [ ] **Customer support chat agents** in PT-BR (handoff, formatting, memory)

**If NONE of the above apply:** do not opt in. This KB would pollute context without adding value. Stop here.

**If at least one applies:** proceed.

## Step 1: add opt-in to the project CLAUDE.md

In the new project, edit (or create) `<project_root>/.claude/CLAUDE.md` and add the section below at the end. Customize the table keeping ONLY the lines relevant to your project.

```markdown
## Knowledge Base — opt-in (this project uses it)

This project uses the cross-codebase KB at `~/.claude/knowledge-base/`. Not auto-loaded — load on demand.

### Read-before-action (load the YAML for the domain you're about to touch)

| Conversation domain | Read this file |
|---------------------|----------------|
| Z-API send-text/send-image, tags, webhook | `~/.claude/knowledge-base/apis/z-api.yaml` |
| Nuvemshop API (products, orders, dimensions) | `~/.claude/knowledge-base/apis/nuvemshop.yaml` |
| Correios shipping calc, token, SP free shipping | `~/.claude/knowledge-base/apis/correios.yaml` |
| OpenAI gpt-5 quirks | `~/.claude/knowledge-base/apis/openai.yaml` |
| n8n workflows (toolWorkflow, memory, expressions) | `~/.claude/knowledge-base/platforms/n8n.yaml` |
| AI agent prompts, hallucination, tool design, chat memory, conversational UX | `~/.claude/knowledge-base/patterns/<topic>.yaml` |
| Historical pitfalls (Isaque V2 build) | `~/.claude/knowledge-base/pitfalls/n8n-isaque-v2.yaml` |

Master index: `~/.claude/knowledge-base/INDEX.md`.

### Update before ending the session (5 triggers)

If during the session ANY of these happened, update the KB before ending — don't wait for the user to ask:

1. A vendor API returned an unexpected status, schema, or undocumented behavior
2. An n8n pitfall that cost >10 min to debug
3. A prompt-engineering pattern with measurable evidence (it worked OR failed)
4. A tool design pattern (input shape, fallback) reused or refined
5. A UX rule validated through actual observation (screenshots, transcripts)

Process:
- Grep first to avoid duplicates: `grep -ri "<key term>" ~/.claude/knowledge-base/`
- Follow YAML schema in `~/.claude/knowledge-base/INDEX.md`
- Cross-link via `related: [other_ids]`
- Full protocol: `~/.claude/knowledge-base/meta/how-to-update.md`

**Anti-patterns (do NOT add):**
- Project-specific code with hardcoded tenant IDs, phone numbers, credentials
- Generic library tutorials
- Day-to-day bug fixes that aren't pattern-level lessons
```

## Step 2: validate opt-in + hook

```bash
cd <project_root>

# 1. Confirm opt-in detected by the hook (grep "knowledge-base" in CLAUDE.md)
grep -l "knowledge-base" .claude/CLAUDE.md CLAUDE.md 2>/dev/null

# 2. Fire the hook manually — should emit JSON with a reminder if there are
#    recent files in docs/audit/, workflows/, supabase/migrations/, memory/
bash ~/.claude/hooks/kb-reminder.sh
```

If the opt-in works, grep returns the CLAUDE.md path. The hook stays silent if no relevant files were recently modified (expected).

## Step 3: first session in the new codebase

Start a Claude session in the new project and ask about something related to the covered domain. Example (if the project uses n8n):

> "I'm going to start building an n8n agent with Z-API. What can you tell me about the pitfalls?"

I (Claude) should:
1. Detect that the project opted in (via CLAUDE.md)
2. Read `apis/z-api.yaml` + `platforms/n8n.yaml` before proposing a solution
3. Apply the learnings (e.g.: warn about ghost 200 in send-image, about toolWorkflow static fields, etc.)

If I do NOT do this, the opt-in was not detected. Check that the word `knowledge-base` appears literally in the project's `.claude/CLAUDE.md`.

## Step 4: how to contribute back to the KB

Each project contributes back. When a new pitfall/pattern emerges:

```bash
# 1. Grep to avoid duplicates
grep -ri "key term" ~/.claude/knowledge-base/

# 2. Edit the domain file
$EDITOR ~/.claude/knowledge-base/apis/z-api.yaml   # or wherever it fits

# 3. Add entry following the schema (id, severity, status, validated_date, description, ...)
# 4. Cross-link with related: [other_ids]
# 5. Update INDEX.md if it's a new category/file
```

The Stop hook and the project-level CLAUDE.md will already REMIND me to do this at the end of each relevant session.

## Cross-machine / team sync

The KB is a directory of files. To share it:

### Option A — dedicated git repo (recommended)

```bash
# Set up once on the master machine
cd ~/.claude/knowledge-base
git init
git remote add origin <git-url>
git add -A && git commit -m "init" && git push -u origin main

# On other machines (replaces the local KB with the repo version)
mv ~/.claude/knowledge-base ~/.claude/knowledge-base.bak
git clone <git-url> ~/.claude/knowledge-base

# Update from another machine
cd ~/.claude/knowledge-base && git pull
```

### Option B — symlink in monorepo

If your team has a config repo:

```bash
ln -s ~/dev/team-configs/claude-kb ~/.claude/knowledge-base
```

### Option C — ad hoc copy

```bash
rsync -a ~/.claude/knowledge-base/ user@other-machine:~/.claude/knowledge-base/
```

## Available learnings to reuse (snapshot 2026-05-24)

Total: ~80 entries, 136 KB of structured YAML.

| File | Entries | Domain summary |
|------|--------:|------------------|
| `apis/z-api.yaml` | 6 | WhatsApp send-image webp render, ghost 200, reply-to messageId, chat tags 21/22/23, instance/token pattern, webhook payload schema |
| `apis/nuvemshop.yaml` | 8 | `permalink` 422 (use handle), `?q=` does not filter by number, multilingual name object, CDN webp/jpg interchangeable, dimensions schema, auth Authentication header (not Authorization), store_id in path |
| `apis/correios.yaml` | 6 | Bearer token cache 3h, two endpoints (prazo/preço), codes SEDEX 04014/PAC 04510, tpObjeto=2 box, largest-product dimensions, SP free shipping CEP ranges pattern |
| `apis/openai.yaml` | 4 | gpt-5 rejects temperature, conservative tendency asking, tool arg packing as single string, $fromAI("query") magic vs other names |
| `platforms/n8n.yaml` | 13 | Postgres queryReplacement CSV, $node[] not callable, set node cross-branch first(), toolWorkflow static fields do not propagate, input mapping multi-fromAI, memory subnode sessionKey syntax, LangChain table schema, ON DELETE CASCADE, formatter chunking \n\n, formatter URL preservation, public API without execute endpoint, settings whitelist strict, handoff requires Z-API tag |
| `patterns/ai-agent-prompts.yaml` | 8 | tool-name centric MANDATORY/NEVER, 6-12KB sweet spot, positive+negative examples pair, context prefix injection, anti-ambiguity, anti-invent, sticky product context, handoff confirmation flow |
| `patterns/hallucination-prevention.yaml` | 5 | Anchor tool output only, business facts authorized, search-empty exact template, guardrail block vs substitute, tool failure graceful |
| `patterns/tool-design.yaml` | 6 | Single input + internal lookup, multi-mode by input shape, guard before side effect, fallback degraded status, log every call, dual-shot delivery |
| `patterns/memory-systems.yaml` | 5 | memoryPostgresChat NON-NEGOTIABLE, sessionKey syntax, reset must clear memory table, redis last_msg stale detection, contextWindowLength sweet spot 25 |
| `patterns/conversational-ux.yaml` | 8 | \n\n chunking, numbered list for options, status as list not prose, no markdown WhatsApp, greet only first turn, reply-to chunk 0 only, handoff 2-turn dance, email as order lookup fallback |
| `pitfalls/n8n-isaque-v2.yaml` | 27 | Consolidated index P01-P28 from the Isaque V2 build |

## How to know if the KB is actually being used

Success signals in the new codebase:

- ✅ I (Claude) reference entries by id in responses ("as per `nuvemshop-q-not-filter-by-number`...")
- ✅ Known errors no longer occur (you do not need to rediscover the send-image ghost 200)
- ✅ New pitfalls that emerge are saved without you asking (did you check the KB's audit/git log?)
- ✅ Stop hook fires reminders when you touched workflow/migration/etc. files

Failure signals:

- ❌ I repeat questions/errors already documented — opt-in was not detected, or I did not read the file
- ❌ Stop hook silent even after a substantial session — check that grep `knowledge-base` in the project's CLAUDE.md returns a result
- ❌ KB stops growing — signal that no one is applying the update trigger

## Shortcut: 1-liner to opt in to a codebase

```bash
cat >> .claude/CLAUDE.md <<'EOF'

## Knowledge Base — opt-in

This project uses ~/.claude/knowledge-base/. Read relevant file(s) per domain
(see ~/.claude/knowledge-base/INDEX.md) before acting. Update before ending
if any of 5 triggers happened (see ~/.claude/knowledge-base/meta/how-to-update.md).
EOF
```

Minimal version — the hook activates because grep "knowledge-base" returns a result. For a complete setup with a domain→file table, use the template from Step 1.
