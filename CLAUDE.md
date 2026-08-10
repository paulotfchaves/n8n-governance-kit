# Equipe Invisível — guia de desenvolvimento

Produto que provisiona, para um usuário **leigo**, seu próprio n8n na Railway + entrega um kit pronto
para Claude Code: um agente `/n8n-ops` governado + conhecimento + tech-search. Extraído de
repos privados de referência (cliente A — n8n-ops; cliente B — provisionamento). **Estes dois repos são SÓ referência —
NÃO modificar nenhum deles.**

## Arquitetura (2 partes)

- **`control-plane/`** — o que o operador roda:
  - `provisioner/railway-provision.mjs` — create-path Railway + `setupN8nInstance` (owner + API key + MCP token + license community).
  - `provisioner/wire-kit.mjs` — injeta os 3 tokens em `settings.local.json`.
  - `provisioner/import-template.mjs` — cria creds + importa workflows com ID-remap (placeholders `{{CRED:}}`/`{{WF:}}`).
  - `onboarding/email-worker/` — Cloudflare Worker que captura a license key do n8n (deploy via wrangler).
  - `templates-catalog/isaque-v1/` — 18 workflows Isaque sanitizados + `manifest.yaml` + `IMPORT-SPEC.md` + `INSTALL.md`.
- **`client-kit/`** — o que o leigo recebe (zip): `.claude/` (slash `/n8n-ops`, settings, hooks, **skills/**: 6 skills n8n — mcp-tools-expert/workflow-patterns/validation/node-config/code-js/expression — + tech-search), `.mcp.json` (`N8N_TOKEN` + `N8N_MCP_TOKEN`), `knowledge/`, `memory/`, `rules/`. **Zero AIOX no client-kit.** As 6 skills n8n (n8n-mcp, licença permissiva) são bundle-OK — o produto **não vende as skills**, vende a **instalação 1-clique + as memórias/hardening proprietários** sobre n8n-ops (o 0,8%).
- **`.claude/` (raiz)** — o **DEV-agent Nova NATIVO** (o "fodão" do operador), **sem AIOX**: `commands/n8n-ops.md`
  (`/n8n-ops` roda direto no Claude Code) + `settings.json` (gates ask/deny) + `hooks/audit-n8n-mutation.sh`
  + `.mcp.json` na raiz (n8n MCP via env `N8N_URL`/`N8N_TOKEN`/`N8N_MCP_TOKEN`; preencha em `.claude/settings.local.json`).
  n8n-ops **não pertence ao AIOX** — roda independente aqui.
- **`squads/n8n-ops/`** — só **referência** (formato AIOX, fonte de onde o nativo foi destilado). NÃO é exigido;
  NÃO vai no client-kit/zip. Ver `squads/n8n-ops/README.md`.

## Regras não-negociáveis

1. **Secret gate antes de QUALQUER push** (já vazou 2x em gates por-pasta): rode no repo inteiro um
   `git grep -lE` dos padrões sensíveis — ids de instância/credencial/token Z-API, store id Nuvemshop,
   host de instância privado, telefones de tenant, chaves `sk-…`/JWT `eyJ…` — e exija **0**. (Os valores
   literais ficam num arquivo gitignored, NUNCA neste doc.)
2. **`_raw/` e `_staging/` são gitignored** — contêm credenciais Z-API vivas do cliente + chaves de teste. NUNCA versionar.
3. **`control-plane/.env` é gitignored** (LICENSE_WORKER_SECRET etc). Só `.env.example` vai pro git.
4. **`git push` / `gh` = @devops** (ou confirmação explícita). Commit local pode.
5. **Validação só conta E2E real** — `--dry-run` e self-report dão falso positivo (ver os bugs de extração do email-worker).

## Testes (rodar antes de commitar)

```bash
npm install --prefix control-plane/control-service  # obrigatório no clone limpo
npm test
```

O runner (`scripts/run-tests.mjs`) descobre automaticamente todos os arquivos de teste via `git ls-files`
(padrão `test-*.mjs`). Não há lista fixa — qualquer novo arquivo de teste rastreado pelo git entra na
suíte sem edição do runner. Testes que precisam de recurso externo indisponível (ex.: `TEST_DATABASE_URL`
para os casos de banco) aparecem como **SKIPPED** com o motivo no resumo; nunca são silenciados nem
contados como sucesso. O resumo imprime contagem numérica de asserções por arquivo e total final.

## Estado

Pipeline inteiro construído e validado E2E (2026-06-17) contra Railway/n8n/Cloudflare reais. Re-validado
E2E completo 2026-08-10 incluindo owner-swap, MCP token pós-swap e fronteira de senha 64/65 (ver
`.superpowers/sdd/progress.md`). Instância "Smoke Teste": já não existe em nenhum workspace (verificado
2026-08-10 via account token — resolvida). Pendente: smoke funcional (chaves reais do cliente); topologia CF em escala.
Pitfalls n8n public API (owner-setup, credential allOf schemas) no KB global `~/.claude/knowledge-base/platforms/n8n.yaml`.
