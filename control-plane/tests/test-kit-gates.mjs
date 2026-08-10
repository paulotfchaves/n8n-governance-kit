// test-kit-gates.mjs — validates the client-kit permission policy (physical gates).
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
for (const d of DESTRUCTIVE) t(`deny covers ${d}`, deny.includes(`mcp__n8n-api__${d}`));

const READONLY = ['mcp__n8n-native__get_workflow_details', 'mcp__n8n-native__search_workflows', 'mcp__n8n-api__n8n_list_workflows', 'mcp__n8n-api__n8n_get_credential_schema', 'mcp__n8n-api__n8n_health_check'];
for (const r of READONLY) t(`allow covers read-only ${r}`, allow.includes(r));

const MUTATIONS = ['mcp__n8n-native__update_workflow', 'mcp__n8n-api__n8n_activate_workflow', 'mcp__n8n-api__n8n_create_credential'];
for (const m of MUTATIONS) t(`ask covers mutation ${m}`, ask.includes(m));

// no overlap between lists
const inter = (a, b) => a.filter((x) => b.includes(x));
t('no overlap allow∩ask', inter(allow, ask).length === 0);
t('no overlap allow∩deny', inter(allow, deny).length === 0);
t('no overlap ask∩deny', inter(ask, deny).length === 0);

// completeness: every known WRITE tool must be GOVERNED (ask or deny), never free
const WRITE_TOOLS = [
  'mcp__n8n-native__update_workflow', 'mcp__n8n-native__publish_workflow', 'mcp__n8n-native__unpublish_workflow', 'mcp__n8n-native__execute_workflow', 'mcp__n8n-native__archive_workflow',
  'mcp__n8n-api__n8n_create_workflow', 'mcp__n8n-api__n8n_update_workflow', 'mcp__n8n-api__n8n_activate_workflow', 'mcp__n8n-api__n8n_deactivate_workflow', 'mcp__n8n-api__n8n_execute_workflow', 'mcp__n8n-api__n8n_trigger_webhook', 'mcp__n8n-api__n8n_create_credential',
  'mcp__n8n-api__n8n_create_project', 'mcp__n8n-api__n8n_update_project', 'mcp__n8n-api__n8n_create_tag', 'mcp__n8n-api__n8n_update_tag', 'mcp__n8n-api__n8n_update_workflow_tags', 'mcp__n8n-api__n8n_create_variable', 'mcp__n8n-api__n8n_create_datatable', 'mcp__n8n-api__n8n_insert_datatable_rows', 'mcp__n8n-api__n8n_update_datatable_rows', 'mcp__n8n-api__n8n_upsert_datatable_row',
  ...DESTRUCTIVE.map((d) => `mcp__n8n-api__${d}`),
];
const governed = new Set([...ask, ...deny]);
for (const w of WRITE_TOOLS) t(`governed (ask|deny): ${w}`, governed.has(w));

console.log(`\n${fails === 0 ? '🎉 ALL PASSED' : `💥 ${fails} FAILURE(S)`} (kit-gates)`);
process.exit(fails === 0 ? 0 : 1);
