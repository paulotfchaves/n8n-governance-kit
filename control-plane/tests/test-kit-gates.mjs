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
