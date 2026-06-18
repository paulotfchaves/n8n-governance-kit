# Client-kit Onda A — Blindar Harness + Gates + Segurança (Plano)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar os 5 furos de governança/segurança do client-kit: completar o `deny` de todos os destrutivos, adicionar allow-list de read-only, criar o hook de auto-backup pré-mutação, criar o `.gitignore` (fecha o vazamento do `N8N_TOKEN`), e criar o `AGENTS.md` (gate do Codex).

**Architecture:** O client-kit é o artefato DISTRIBUÍDO (vai no zip, AIOX-free). As mudanças são em config/hooks/markdown do kit. Os testes ficam em `control-plane/tests/` (NÃO entram no zip — `KIT_ITEMS` não os inclui) e validam a config lendo `../../client-kit/...`. Hooks seguem a filosofia do `audit-n8n-mutation.sh`: **best-effort, nunca bloqueiam** (`exit 0`).

**Tech Stack:** JSON (settings), Bash (hooks), Markdown (AGENTS.md), Node 20 (testes via `node`, harness inline estilo `test-gate.mjs`).

## Global Constraints

- **Client-kit = artefato distribuído.** Mudanças nele vão pro zip do comprador. Nada de AIOX no kit. Testes NUNCA no kit — ficam em `control-plane/tests/`.
- **Gates são físicos:** `.claude/settings.json` (`allow` read-only, `ask` mutação, `deny` destrutivo) + hooks. A política do `settings.json` deve bater com a tabela de risco do `.claude/commands/n8n-ops.md` (delete = ⛔ deny).
- **Hooks nunca hard-block:** `set -u`, sem `set -e`, `exit 0` sempre (mesma filosofia do `audit-n8n-mutation.sh`). Falha de I/O/rede não pode abortar a operação do leigo.
- **Backup path:** `workflows/backups/<id>__<label>__<UTC>.json` (UTC ISO-8601, `:` → `-`).
- **Segredos:** `N8N_URL`/`N8N_TOKEN` lidos de env ou `.claude/settings.local.json` (igual ao `n8n-check.sh`). `settings.local.json` contém o token → **DEVE** ser gitignored.
- **`archive`/`unpublish`/`deactivate` ficam em `ask`** (reversíveis); só os `n8n_delete_*` (irreversíveis) vão pro `deny`. Decisão de produto: o leigo confirma operações reversíveis; deletes só pela UI do n8n.
- **Sem overlap** entre `allow`/`ask`/`deny` (um tool em uma lista só).
- **Copy em pt-BR.** Node 20, bash POSIX-ish.

---

## File Structure

```
client-kit/
├── .claude/settings.json         # MODIFY: completar deny + allow read-only + wire auto-backup
├── .claude/hooks/auto-backup.sh  # CREATE: snapshot pre-mutacao (best-effort)
├── .gitignore                    # CREATE: settings.local.json, .equipe/, credenciais/, artefatos
├── AGENTS.md                     # CREATE: gate Codex (paridade de governanca com CLAUDE.md)
└── install.sh                    # MODIFY: ITEMS += .gitignore, AGENTS.md
control-plane/
├── onboarding/kit-builder.mjs    # MODIFY: KIT_ITEMS += .gitignore, AGENTS.md
└── tests/
    ├── test-kit-gates.mjs        # CREATE
    ├── test-auto-backup.mjs      # CREATE
    ├── test-kit-distribution.mjs # CREATE
    └── test-agents-md.mjs        # CREATE
```

---

## Task 1: Completar gates do `settings.json` (deny total + allow read-only)

**Files:**
- Modify: `client-kit/.claude/settings.json`
- Test: `control-plane/tests/test-kit-gates.mjs`

**Interfaces:**
- Consumes: nada.
- Produces: política de permissão canônica do kit — `deny` cobre todos os `n8n_delete_*`; `allow` cobre os read-only; `ask` cobre as mutações reversíveis.

- [ ] **Step 1: Escrever o teste que falha `control-plane/tests/test-kit-gates.mjs`**

```javascript
// test-kit-gates.mjs — valida a politica de permissao do client-kit (gates fisicos).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETTINGS = join(HERE, '..', '..', 'client-kit', '.claude', 'settings.json');
const cfg = JSON.parse(readFileSync(SETTINGS, 'utf8'));
const { allow = [], ask = [], deny = [] } = cfg.permissions || {};

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

const DESTRUCTIVE = ['n8n_delete_workflow', 'n8n_delete_credential', 'n8n_delete_user', 'n8n_delete_project', 'n8n_delete_tag', 'n8n_delete_variable', 'n8n_delete_datatable_rows', 'n8n_delete_execution'];
for (const d of DESTRUCTIVE) t(`deny cobre ${d}`, deny.includes(`mcp__n8n-api__${d}`));

const READONLY = ['mcp__n8n-native__get_workflow_details', 'mcp__n8n-native__search_workflows', 'mcp__n8n-api__n8n_list_workflows', 'mcp__n8n-api__n8n_get_credential_schema', 'mcp__n8n-api__n8n_health_check'];
for (const r of READONLY) t(`allow cobre read-only ${r}`, allow.includes(r));

const MUTATIONS = ['mcp__n8n-native__update_workflow', 'mcp__n8n-api__n8n_activate_workflow', 'mcp__n8n-api__n8n_create_credential'];
for (const m of MUTATIONS) t(`ask cobre mutacao ${m}`, ask.includes(m));

// sem overlap entre listas
const inter = (a, b) => a.filter((x) => b.includes(x));
t('sem overlap allow∩ask', inter(allow, ask).length === 0);
t('sem overlap allow∩deny', inter(allow, deny).length === 0);
t('sem overlap ask∩deny', inter(ask, deny).length === 0);

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (kit-gates)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node control-plane/tests/test-kit-gates.mjs`
Expected: FAIL nos `deny cobre n8n_delete_user/...` e nos `allow cobre read-only ...` (a config atual só nega 2 deletes e não tem `allow`).

- [ ] **Step 3: Substituir `client-kit/.claude/settings.json` pela versão endurecida**

```json
{
  "$comment": "n8n-ops-kit — bloqueio fisico de governanca. DESTRUTIVOS (deletes) em deny (irreversiveis, so via UI do n8n). MUTACOES reversiveis em ask. READ-ONLY em allow (sem friccao). Hooks: auto-backup ANTES de mutar + audit (pre e post). Token/URL em settings.local.json (env), nao aqui.",
  "permissions": {
    "allow": [
      "mcp__n8n-native__search_workflows",
      "mcp__n8n-native__search_nodes",
      "mcp__n8n-native__search_executions",
      "mcp__n8n-native__search_data_tables",
      "mcp__n8n-native__search_folders",
      "mcp__n8n-native__search_projects",
      "mcp__n8n-native__get_workflow_details",
      "mcp__n8n-native__get_execution",
      "mcp__n8n-native__get_node_types",
      "mcp__n8n-native__get_suggested_nodes",
      "mcp__n8n-native__get_sdk_reference",
      "mcp__n8n-api__n8n_list_workflows",
      "mcp__n8n-api__n8n_list_credentials",
      "mcp__n8n-api__n8n_list_executions",
      "mcp__n8n-api__n8n_list_projects",
      "mcp__n8n-api__n8n_list_tags",
      "mcp__n8n-api__n8n_list_users",
      "mcp__n8n-api__n8n_list_variables",
      "mcp__n8n-api__n8n_list_datatables",
      "mcp__n8n-api__n8n_get_workflow",
      "mcp__n8n-api__n8n_get_workflow_tags",
      "mcp__n8n-api__n8n_get_execution",
      "mcp__n8n-api__n8n_get_credential_schema",
      "mcp__n8n-api__n8n_get_tag",
      "mcp__n8n-api__n8n_get_user",
      "mcp__n8n-api__n8n_get_datatable",
      "mcp__n8n-api__n8n_get_datatable_rows",
      "mcp__n8n-api__n8n_health_check",
      "mcp__n8n-api__n8n_generate_audit"
    ],
    "ask": [
      "mcp__n8n-native__update_workflow",
      "mcp__n8n-native__publish_workflow",
      "mcp__n8n-native__unpublish_workflow",
      "mcp__n8n-native__execute_workflow",
      "mcp__n8n-native__archive_workflow",
      "mcp__n8n-api__n8n_create_workflow",
      "mcp__n8n-api__n8n_update_workflow",
      "mcp__n8n-api__n8n_activate_workflow",
      "mcp__n8n-api__n8n_deactivate_workflow",
      "mcp__n8n-api__n8n_execute_workflow",
      "mcp__n8n-api__n8n_trigger_webhook",
      "mcp__n8n-api__n8n_create_credential",
      "Bash(git push:*)",
      "Bash(gh pr create:*)",
      "Bash(gh pr merge:*)"
    ],
    "deny": [
      "mcp__n8n-api__n8n_delete_workflow",
      "mcp__n8n-api__n8n_delete_credential",
      "mcp__n8n-api__n8n_delete_user",
      "mcp__n8n-api__n8n_delete_project",
      "mcp__n8n-api__n8n_delete_tag",
      "mcp__n8n-api__n8n_delete_variable",
      "mcp__n8n-api__n8n_delete_datatable_rows",
      "mcp__n8n-api__n8n_delete_execution"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "mcp__n8n-native__(update_workflow|archive_workflow|publish_workflow|unpublish_workflow)|mcp__n8n-api__n8n_(update_workflow|activate_workflow|deactivate_workflow)",
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/auto-backup.sh" }
        ]
      },
      {
        "matcher": "mcp__n8n-native__update_workflow|mcp__n8n-native__publish_workflow|mcp__n8n-native__unpublish_workflow|mcp__n8n-native__execute_workflow|mcp__n8n-native__archive_workflow|mcp__n8n-api__n8n_create_workflow|mcp__n8n-api__n8n_update_workflow|mcp__n8n-api__n8n_activate_workflow|mcp__n8n-api__n8n_deactivate_workflow|mcp__n8n-api__n8n_execute_workflow|mcp__n8n-api__n8n_trigger_webhook|mcp__n8n-api__n8n_create_credential",
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/audit-n8n-mutation.sh pre" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "mcp__n8n-native__update_workflow|mcp__n8n-native__publish_workflow|mcp__n8n-native__unpublish_workflow|mcp__n8n-native__execute_workflow|mcp__n8n-native__archive_workflow|mcp__n8n-api__n8n_create_workflow|mcp__n8n-api__n8n_update_workflow|mcp__n8n-api__n8n_activate_workflow|mcp__n8n-api__n8n_deactivate_workflow|mcp__n8n-api__n8n_execute_workflow|mcp__n8n-api__n8n_trigger_webhook|mcp__n8n-api__n8n_create_credential",
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/audit-n8n-mutation.sh post" }
        ]
      }
    ]
  }
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node control-plane/tests/test-kit-gates.mjs`
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (kit-gates)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add client-kit/.claude/settings.json control-plane/tests/test-kit-gates.mjs
git commit -m "feat(client-kit): completar deny de destrutivos + allow read-only + wire auto-backup"
```

---

## Task 2: Hook de auto-backup pré-mutação

**Files:**
- Create: `client-kit/.claude/hooks/auto-backup.sh`
- Test: `control-plane/tests/test-auto-backup.mjs`

**Interfaces:**
- Consumes: payload PreToolUse no stdin (JSON com o id do workflow em `id`/`workflowId`); `N8N_URL`/`N8N_TOKEN` de env ou `settings.local.json`.
- Produces: snapshot em `$CLAUDE_PROJECT_DIR/workflows/backups/<id>__pre-mutation__<UTC>.json`. Em `BACKUP_DRY_RUN=1` imprime o path e sai sem curl. Sem id no payload → `exit 0` silencioso. NUNCA bloqueia.

- [ ] **Step 1: Escrever o teste que falha `control-plane/tests/test-auto-backup.mjs`**

```javascript
// test-auto-backup.mjs — valida extracao de id + path do hook (modo dry-run, sem rede).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOK = join(HERE, '..', '..', 'client-kit', '.claude', 'hooks', 'auto-backup.sh');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };
const run = (payload) => execFileSync('bash', [HOOK], {
  input: payload, encoding: 'utf8',
  env: { ...process.env, BACKUP_DRY_RUN: '1', CLAUDE_PROJECT_DIR: '/tmp/kit-test' },
}).trim();

const withId = run('{"tool_name":"mcp__n8n-api__n8n_update_workflow","tool_input":{"id":"abc123","name":"x"}}');
t('dry-run imprime path com o id', withId.startsWith('/tmp/kit-test/workflows/backups/abc123__pre-mutation__'));
t('path termina em .json', withId.endsWith('.json'));

const withWorkflowId = run('{"tool_input":{"workflowId":"wf_9"}}');
t('aceita workflowId', withWorkflowId.includes('/workflows/backups/wf_9__pre-mutation__'));

const noId = run('{"tool_name":"mcp__n8n-api__n8n_create_workflow","tool_input":{"name":"novo"}}');
t('sem id (create) → saida vazia', noId === '');

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (auto-backup)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node control-plane/tests/test-auto-backup.mjs`
Expected: FAIL — `bash: .../auto-backup.sh: No such file or directory` (execFileSync lança).

- [ ] **Step 3: Criar `client-kit/.claude/hooks/auto-backup.sh`**

```bash
#!/usr/bin/env bash
# auto-backup.sh — PreToolUse: snapshot do workflow ANTES de mutar, em workflows/backups/.
# Best-effort: NUNCA bloqueia (mesma filosofia do audit). Le N8N_URL/N8N_TOKEN de env ou settings.local.json.
# BACKUP_DRY_RUN=1 → imprime o path que salvaria e sai (p/ teste), sem curl.
set -u

ROOT="${CLAUDE_PROJECT_DIR:-.}"
LOCAL="$ROOT/.claude/settings.local.json"
OUT_DIR="$ROOT/workflows/backups"

read_json() { # $1 = chave
  [ -f "$LOCAL" ] || return 0
  grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$LOCAL" | head -1 | sed -E 's/.*"([^"]*)"$/\1/'
}

PAYLOAD="$(cat 2>/dev/null || true)"
WID="$(printf '%s' "$PAYLOAD" | grep -oE '"(workflowId|id)"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' 2>/dev/null || true)"
[ -z "$WID" ] && exit 0   # sem id (ex: create) → nada a backupar

TS="$(date -u +%Y-%m-%dT%H-%M-%SZ 2>/dev/null || echo unknown)"
OUT="$OUT_DIR/${WID}__pre-mutation__${TS}.json"

if [ "${BACKUP_DRY_RUN:-0}" = "1" ]; then echo "$OUT"; exit 0; fi

URL="${N8N_URL:-$(read_json N8N_URL)}"
TOKEN="${N8N_TOKEN:-$(read_json N8N_TOKEN)}"
case "$URL" in ""|*SUA-INSTANCIA*) exit 0 ;; esac
case "$TOKEN" in ""|*COLE_AQUI*) exit 0 ;; esac
URL="${URL%/}"

mkdir -p "$OUT_DIR" 2>/dev/null || true
curl -s --max-time 20 -H "X-N8N-API-KEY: $TOKEN" "$URL/api/v1/workflows/$WID" -o "$OUT" 2>/dev/null || true
[ -s "$OUT" ] || rm -f "$OUT" 2>/dev/null || true   # remove backup vazio/erro
exit 0
```

- [ ] **Step 4: Tornar executável e rodar o teste**

Run:
```bash
chmod +x client-kit/.claude/hooks/auto-backup.sh && node control-plane/tests/test-auto-backup.mjs
```
Expected: todos `✅ PASS`; `🎉 TODOS PASSARAM (auto-backup)`; exit 0.

- [ ] **Step 5: Commit**

```bash
git add client-kit/.claude/hooks/auto-backup.sh control-plane/tests/test-auto-backup.mjs
git commit -m "feat(client-kit): hook de auto-backup pre-mutacao (best-effort, nunca bloqueia)"
```

---

## Task 3: `.gitignore` do kit + propagar `.gitignore`/`AGENTS.md` na distribuição

**Files:**
- Create: `client-kit/.gitignore`
- Modify: `client-kit/install.sh` (linha `ITEMS=(...)`)
- Modify: `control-plane/onboarding/kit-builder.mjs` (linha `KIT_ITEMS = [...]`)
- Test: `control-plane/tests/test-kit-distribution.mjs`

**Interfaces:**
- Consumes: `buildKitZip(clientKitDir, buildRoot, jobId, tokens)` (de `kit-builder.mjs`).
- Produces: zip distribuído contém `.gitignore` e `AGENTS.md`; `settings.local.json` (com o token) fica protegido por `.gitignore` no destino.

- [ ] **Step 1: Escrever o teste que falha `control-plane/tests/test-kit-distribution.mjs`**

```javascript
// test-kit-distribution.mjs — garante que .gitignore e AGENTS.md entram no zip distribuido.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildKitZip } from '../onboarding/kit-builder.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT_KIT = join(HERE, '..', '..', 'client-kit');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

const tmp = mkdtempSync(join(tmpdir(), 'kit-dist-'));
try {
  const { zipPath } = buildKitZip(CLIENT_KIT, tmp, 'disttest', {});
  const listing = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  t('.gitignore no zip', /(^|\n)\.gitignore(\n|$)/.test(listing));
  t('AGENTS.md no zip', /(^|\n)AGENTS\.md(\n|$)/.test(listing));
  t('CLAUDE.md ainda no zip (sanidade)', /(^|\n)CLAUDE\.md(\n|$)/.test(listing));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (kit-distribution)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node control-plane/tests/test-kit-distribution.mjs`
Expected: FAIL em `.gitignore no zip` e `AGENTS.md no zip` (ainda não existem nem estão em `KIT_ITEMS`). `CLAUDE.md` passa.

- [ ] **Step 3: Criar `client-kit/.gitignore`**

```gitignore
# n8n-ops-kit — NUNCA versionar segredos nem estado local.
# settings.local.json carrega o N8N_TOKEN (e N8N_MCP_TOKEN) — vazaria se commitado.
.claude/settings.local.json

# Identidade do comprador + credenciais intake (preenchidas pelo usuario)
.equipe/
credenciais/

# Artefatos do instalador
.n8n-ops-kit-backup-*/
.n8n-ops-kit-stage-*/
.n8n-ops-kit-install.log
```

- [ ] **Step 4: Adicionar `.gitignore` e `AGENTS.md` ao `ITEMS` do `install.sh`**

Em `client-kit/install.sh`, trocar a linha:
```bash
ITEMS=(".claude" ".mcp.json" "CLAUDE.md" "knowledge" "memory" "rules")
```
por:
```bash
ITEMS=(".claude" ".mcp.json" "CLAUDE.md" "AGENTS.md" ".gitignore" "knowledge" "memory" "rules")
```

- [ ] **Step 5: Adicionar `.gitignore` e `AGENTS.md` ao `KIT_ITEMS` do `kit-builder.mjs`**

Em `control-plane/onboarding/kit-builder.mjs`, trocar a linha:
```javascript
const KIT_ITEMS = ['.claude', '.mcp.json', 'CLAUDE.md', 'knowledge', 'memory', 'rules'];
```
por:
```javascript
const KIT_ITEMS = ['.claude', '.mcp.json', 'CLAUDE.md', 'AGENTS.md', '.gitignore', 'knowledge', 'memory', 'rules'];
```

> NOTA: o teste só passa após a Task 4 criar `client-kit/AGENTS.md` (o `cpSync`/zip só inclui itens existentes). Se rodar isoladamente antes da Task 4, `AGENTS.md no zip` ainda falha — esperado; revalide ao fim da Task 4.

- [ ] **Step 6: Commit**

```bash
git add client-kit/.gitignore client-kit/install.sh control-plane/onboarding/kit-builder.mjs control-plane/tests/test-kit-distribution.mjs
git commit -m "feat(client-kit): .gitignore (protege N8N_TOKEN) + distribuir .gitignore/AGENTS.md no zip"
```

---

## Task 4: `AGENTS.md` — gate de governança do Codex

**Files:**
- Create: `client-kit/AGENTS.md`
- Test: `control-plane/tests/test-agents-md.mjs`

**Interfaces:**
- Consumes: nada.
- Produces: `client-kit/AGENTS.md` com as não-negociáveis de operação n8n para o Codex (paridade com `CLAUDE.md`).

- [ ] **Step 1: Escrever o teste que falha `control-plane/tests/test-agents-md.mjs`**

```javascript
// test-agents-md.mjs — garante que AGENTS.md existe e cobre as ancoras de governanca.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENTS = join(HERE, '..', '..', 'client-kit', 'AGENTS.md');

let fails = 0;
const t = (name, cond) => { const ok = !!cond; if (!ok) fails++; console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${name}`); };

let txt = '';
try { txt = readFileSync(AGENTS, 'utf8'); } catch { /* falha abaixo */ }
t('AGENTS.md existe e nao-vazio', txt.length > 200);
for (const anchor of ['/n8n-ops', 'aprova', 'backup', 'settings.local.json', 'native', 'Railway']) {
  t(`cobre ancora "${anchor}"`, txt.toLowerCase().includes(anchor.toLowerCase()));
}

console.log(`\n${fails === 0 ? '🎉 TODOS PASSARAM' : `💥 ${fails} FALHA(S)`} (agents-md)`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node control-plane/tests/test-agents-md.mjs`
Expected: FAIL — `AGENTS.md existe e nao-vazio` (arquivo não existe).

- [ ] **Step 3: Criar `client-kit/AGENTS.md`**

```markdown
# AGENTS.md — operação n8n governada (Codex)

Este projeto opera uma instância n8n com **máxima governança**. Você (Codex) é o operador.
Vale a mesma lei do `CLAUDE.md`: **nenhuma automação executa, ativa ou é modificada sem aprovação
explícita do usuário.** Toda mutação tem backup antes e log depois.

## Como operar

Aja como **Nova**, a guardiã da instância n8n (a persona completa está em `.claude/commands/n8n-ops.md`).
Para inspeção (list/get/search/health) aja direto; para qualquer mutação, peça confirmação — e o harness
também exige (`.claude/settings.json`).

## Classificação de risco (gate por nível)

| Nível | Operações | Gate |
|-------|-----------|------|
| 🟢 Baixo (auto) | list, get, search, health, inspect | Executa direto (`allow`) |
| 🟡 Médio (log) | create workflow (inativo), test credential | Executa + audit |
| 🔴 Alto (aprovação) | execute, activate, deactivate, update, publish, archive | Harness pede confirmação (`ask`) |
| ⛔ Bloqueado (deny) | **delete** workflow/credencial/user/project/tag/variable/datatable/execution | Harness BLOQUEIA — deletar é só na UI do n8n |

Esses gates são **físicos** (`.claude/settings.json`): `ask` força prompt antes da mutação; `deny` bloqueia
os deletes. O hook `auto-backup.sh` faz snapshot antes de mutar; o `audit-n8n-mutation.sh` registra tudo.

## Não-negociáveis

1. **Backup antes de modificar** qualquer workflow/credencial (`workflows/backups/<id>__<slug>__<UTC>.json`).
2. **MCP native-first:** prefira `mcp__n8n-native__*`; só caia pro `mcp__n8n-api__*` quando faltar capacidade.
3. **Validação só conta E2E real** — `validate`/pin dão falso positivo; confirme com payload de produção.
4. **Integração de risco testa isolada** (cópia roteada por identificador de teste) antes de tocar produção.
5. **Naming `[Categoria] Nome`** + **Error Trigger** (`settings.errorWorkflow`) obrigatório p/ ativar.
6. **Credenciais:** `N8N_URL` e `N8N_TOKEN` são da SUA instância n8n (NÃO o token da Railway), vivem em
   `.claude/settings.local.json` (gitignored, nunca versione). Antes de operar: `bash .claude/hooks/n8n-check.sh`.
7. **Operação sensível** (git push, deploy, criar serviço na **Railway**) → pare e confirme com o usuário.

## Conhecimento embarcado

Consulte antes de construir: `knowledge/` (APIs, padrões, plataforma n8n, pitfalls), `memory/` (cicatrizes
de produção — leia o `MEMORY.md`), `rules/n8n-governance.md`. Use as skills n8n em `.claude/skills/`.
```

- [ ] **Step 4: Rodar e ver passar (este teste + o de distribuição da Task 3)**

Run:
```bash
node control-plane/tests/test-agents-md.mjs && node control-plane/tests/test-kit-distribution.mjs
```
Expected: ambos `🎉 TODOS PASSARAM` (agora `AGENTS.md no zip` passa, pois o arquivo existe e está em `KIT_ITEMS`).

- [ ] **Step 5: Rodar TODA a suíte da Onda A**

Run:
```bash
node control-plane/tests/test-kit-gates.mjs && node control-plane/tests/test-auto-backup.mjs && node control-plane/tests/test-kit-distribution.mjs && node control-plane/tests/test-agents-md.mjs
```
Expected: 4 suítes `🎉 TODOS PASSARAM`.

- [ ] **Step 6: Commit**

```bash
git add client-kit/AGENTS.md control-plane/tests/test-agents-md.mjs
git commit -m "feat(client-kit): AGENTS.md — gate de governanca n8n para o Codex"
```

---

## Self-Review (preenchido)

**1. Cobertura (gaps 1-5):**

| Gap | Task |
|---|---|
| 1. Deny incompleto (delete_user/project/tag/variable/datatable/execution) | Task 1 |
| 2. Sem allow-list read-only | Task 1 |
| 3. Sem hook de auto-backup | Task 2 (+ wire no settings em Task 1) |
| 4. `settings.local.json` não gitignored (vaza token) | Task 3 |
| 5. Sem `AGENTS.md` (Codex) | Tasks 3 (distribuição) + 4 (conteúdo) |

**2. Placeholder scan:** sem TBD/TODO. Todo passo tem conteúdo completo. A NOTA na Task 3/Step 5 é uma dependência de ordem explícita (AGENTS.md vem na Task 4), revalidada no Step 4 da Task 4 — não é placeholder.

**3. Consistência:** o matcher do auto-backup hook (Task 1, dentro do settings.json) referencia `.claude/hooks/auto-backup.sh` criado na Task 2 — wiring na Task 1, script na Task 2 (a config é inerte até o arquivo existir; sem quebra, pois hook ausente é no-op). `KIT_ITEMS`/`ITEMS` em Task 3 incluem `AGENTS.md` criado na Task 4 — dependência sinalizada. Nomes de tools e paths consistentes com `settings.json`/`n8n-check.sh`/`kit-builder.mjs` reais.

**Nota de ordering para o executor:** as Tasks 1→4 são sequenciais. O teste de distribuição (Task 3) só fica 100% verde após a Task 4 (AGENTS.md existir). O Step 5 da Task 4 revalida a suíte inteira.
```
