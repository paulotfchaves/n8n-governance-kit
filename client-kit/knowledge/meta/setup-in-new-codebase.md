---
sanitized: true
sanitized_at: "2026-06-16"
sanitized_note: "tenant data (phones, resource IDs, instance URL, client name) -> placeholders; contexto tecnico preservado verbatim"
---
# Runbook: ativar este KB em uma nova codebase

Tempo estimado: **3-5 minutos**. Reaproveita ~80 entries de aprendizados validados (Z-API, Nuvemshop, Correios, OpenAI gpt-5, n8n, prompt engineering, conversational UX, hallucination prevention, tool design, memory systems).

## Pré-requisitos

- `~/.claude/knowledge-base/` populado nesta máquina. Verifique:
  ```bash
  ls ~/.claude/knowledge-base/INDEX.md && echo "OK" || echo "MISSING"
  ```
  Se MISSING, primeiro popule (clone do repo de KB OU copie de outra máquina). Veja seção **Sincronização entre máquinas** no fim.

- Hook `~/.claude/hooks/kb-reminder.sh` instalado e referenciado em `~/.claude/settings.json` na seção `hooks.Stop`. Verifique:
  ```bash
  test -x ~/.claude/hooks/kb-reminder.sh && \
  jq -e '.hooks.Stop[].hooks[] | select(.command | contains("kb-reminder.sh"))' ~/.claude/settings.json \
  && echo "OK" || echo "MISSING — see meta/install-hook.md"
  ```

## Decisão prévia: esta codebase é elegível?

A KB cobre estes domínios. Marque os que se aplicam ao projeto:

- [ ] **n8n** (workflows, AI Agent LangChain, toolWorkflow, memory subnodes, expressions)
- [ ] **Z-API** (WhatsApp Brazilian provider — send-text, send-image, tags, webhook)
- [ ] **Nuvemshop / Tiendanube** (e-commerce API — products, orders, dimensions)
- [ ] **Correios** (Brazilian postal API — token cache, prazo/preço, SP free shipping)
- [ ] **OpenAI gpt-5** (especialmente via LangChain agent)
- [ ] **Customer support chat agents** em PT-BR (handoff, formatting, memory)

**Se NENHUMA marcação se aplica:** não opt-in. Esta KB poluiria o contexto sem agregar valor. Pare aqui.

**Se pelo menos uma se aplica:** prossiga.

## Passo 1: adicionar opt-in no project CLAUDE.md

No projeto novo, edite (ou crie) `<project_root>/.claude/CLAUDE.md` e adicione a seção abaixo no fim. Customize a tabela mantendo APENAS as linhas relevantes pro seu projeto.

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

## Passo 2: validar opt-in + hook

```bash
cd <project_root>

# 1. Confirma opt-in detectado pelo hook (grep "knowledge-base" in CLAUDE.md)
grep -l "knowledge-base" .claude/CLAUDE.md CLAUDE.md 2>/dev/null

# 2. Dispara o hook manualmente — deve emitir JSON com reminder se houver arquivos
#    recentes em docs/audit/, workflows/, supabase/migrations/, memory/
bash ~/.claude/hooks/kb-reminder.sh
```

Se opt-in funcionar, o grep retorna o caminho do CLAUDE.md. Hook fica silente se não há arquivos relevantes modificados recentemente (esperado).

## Passo 3: primeira sessão na nova codebase

Inicie uma sessão Claude no novo projeto e peça algo relacionado ao domínio coberto. Exemplo (se o projeto usa n8n):

> "Vou começar a construir um agente n8n com Z-API. O que sabe me dizer sobre os pitfalls?"

Eu (Claude) devo:
1. Detectar que o projeto opted-in (via CLAUDE.md)
2. Ler `apis/z-api.yaml` + `platforms/n8n.yaml` antes de propor solução
3. Aplicar os aprendizados (ex: avisar sobre ghost 200 em send-image, sobre toolWorkflow static fields, etc.)

Se eu NÃO fizer isso, o opt-in não foi detectado. Verifique se a palavra `knowledge-base` aparece literalmente no `.claude/CLAUDE.md` do projeto.

## Passo 4: como contribuir para a KB

Cada projeto contribui de volta. Quando um novo pitfall/pattern emergir:

```bash
# 1. Grep para não duplicar
grep -ri "termo chave" ~/.claude/knowledge-base/

# 2. Editar o arquivo do domínio
$EDITOR ~/.claude/knowledge-base/apis/z-api.yaml   # ou onde couber

# 3. Adicionar entry seguindo o schema (id, severity, status, validated_date, description, ...)
# 4. Cross-linkar com related: [outros_ids]
# 5. Atualizar INDEX.md se for nova categoria/file
```

O hook Stop e o CLAUDE.md project-level já me LEMBRARÃO de fazer isso ao final de cada sessão relevante.

## Sincronização entre máquinas / equipes

A KB é um diretório de arquivos. Pra compartilhar:

### Opção A — git repo dedicado (recomendado)

```bash
# Setup uma vez na máquina mestre
cd ~/.claude/knowledge-base
git init
git remote add origin <git-url>
git add -A && git commit -m "init" && git push -u origin main

# Em outras máquinas (substitui a KB local pela do repo)
mv ~/.claude/knowledge-base ~/.claude/knowledge-base.bak
git clone <git-url> ~/.claude/knowledge-base

# Atualizar de outra máquina
cd ~/.claude/knowledge-base && git pull
```

### Opção B — symlink em monorepo

Se sua equipe tem um repo de configs:

```bash
ln -s ~/dev/team-configs/claude-kb ~/.claude/knowledge-base
```

### Opção C — copy ad hoc

```bash
rsync -a ~/.claude/knowledge-base/ user@other-machine:~/.claude/knowledge-base/
```

## Aprendizados disponíveis para reaproveitar (snapshot 2026-05-24)

Total: ~80 entries, 136 KB de YAML estruturado.

| File | Entries | Domínio resumido |
|------|--------:|------------------|
| `apis/z-api.yaml` | 6 | WhatsApp send-image webp render, ghost 200, reply-to messageId, chat tags 21/22/23, instance/token pattern, webhook payload schema |
| `apis/nuvemshop.yaml` | 8 | `permalink` 422 (use handle), `?q=` não filtra por number, multilingual name object, CDN webp/jpg interchangeable, dimensions schema, auth Authentication header (não Authorization), store_id no path |
| `apis/correios.yaml` | 6 | Bearer token cache 3h, dois endpoints (prazo/preço), códigos SEDEX 04014/PAC 04510, tpObjeto=2 caixa, largest-product dimensions, SP free shipping CEP ranges pattern |
| `apis/openai.yaml` | 4 | gpt-5 rejeita temperature, conservative tendência asking, tool arg packing em string única, $fromAI("query") magic vs outros nomes |
| `platforms/n8n.yaml` | 13 | Postgres queryReplacement CSV, $node[] não callable, set node cross-branch first(), toolWorkflow static fields não propagam, input mapping multi-fromAI, memory subnode sessionKey syntax, LangChain table schema, ON DELETE CASCADE, formatter chunking \n\n, formatter URL preservation, public API sem execute endpoint, settings whitelist strict, handoff precisa Z-API tag |
| `patterns/ai-agent-prompts.yaml` | 8 | tool-name centric MANDATORY/NEVER, 6-12KB sweet spot, positive+negative examples pair, context prefix injection, anti-ambiguity, anti-invent, sticky product context, handoff confirmation flow |
| `patterns/hallucination-prevention.yaml` | 5 | Anchor tool output only, business facts authorized, search-empty exact template, guardrail block vs substitute, tool failure graceful |
| `patterns/tool-design.yaml` | 6 | Single input + internal lookup, multi-mode by input shape, guard before side effect, fallback degraded status, log every call, dual-shot delivery |
| `patterns/memory-systems.yaml` | 5 | memoryPostgresChat NON-NEGOTIABLE, sessionKey syntax, reset must clear memory table, redis last_msg stale detection, contextWindowLength sweet spot 25 |
| `patterns/conversational-ux.yaml` | 8 | \n\n chunking, numbered list for options, status as list not prose, no markdown WhatsApp, greet only first turn, reply-to chunk 0 only, handoff 2-turn dance, email as order lookup fallback |
| `pitfalls/n8n-isaque-v2.yaml` | 27 | Index consolidado P01-P28 do build Isaque V2 |

## Como saber se a KB está sendo aproveitada de verdade

Sinais de sucesso na nova codebase:

- ✅ Eu (Claude) referencio entries por id em respostas ("conforme `nuvemshop-q-not-filter-by-number`...")
- ✅ Erros conhecidos não acontecem mais (você não precisa redescobrir o ghost 200 do send-image)
- ✅ Novos pitfalls que emergirem são salvos sem você pedir (verificou audit/git log da KB?)
- ✅ Stop hook dispara reminders quando você tocou arquivos de workflows/migrations/etc.

Sinais de fracasso:

- ❌ Eu repito perguntas/erros já documentados — opt-in não foi detectado, ou eu não leu o file
- ❌ Stop hook silente mesmo após sessão substancial — verifique se grep `knowledge-base` no CLAUDE.md do projeto retorna
- ❌ KB para de crescer — sinal que ninguém está aplicando o trigger update

## Atalho: 1-liner pra opt-in numa codebase

```bash
cat >> .claude/CLAUDE.md <<'EOF'

## Knowledge Base — opt-in

This project uses ~/.claude/knowledge-base/. Read relevant file(s) per domain
(see ~/.claude/knowledge-base/INDEX.md) before acting. Update before ending
if any of 5 triggers happened (see ~/.claude/knowledge-base/meta/how-to-update.md).
EOF
```

Versão mínima — o hook ativa porque grep "knowledge-base" retorna. Para um setup completo com tabela domínio→arquivo, use o template do Passo 1.
