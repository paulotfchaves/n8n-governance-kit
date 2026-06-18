# Operação n8n governada — instruções do projeto

Este projeto opera uma instância n8n com **máxima governança**. O assistente (Claude Code) é o
operador. Nenhuma automação executa, ativa ou é modificada sem aprovação explícita.

## Primeiro: `/configurar`

Antes de operar o n8n, rode **`/configurar`** uma vez — define como a Nova fala com você (nível de
linguagem + autonomia) e grava `preferencias.json`. Enquanto não estiver preenchido, o hook
`preferencias-gate.sh` **bloqueia mutações** (leitura continua liberada). Claude **e** Codex leem esse arquivo.

## Como operar

Digite **`/n8n-ops`** para ativar a Nova (a guardiã). Ela aplica gates de aprovação, backup antes de
modificar, audit log e rollback. Para inspeção de leitura (listar, ver execução) ela age direto; para
qualquer mutação ela pede confirmação — e o harness também (`.claude/settings.json`).

## Conhecimento embarcado (consulte antes de construir)

| Pasta | O que tem |
|-------|-----------|
| `knowledge/` | APIs (Z-API, Nuvemshop, Correios, OpenAI), padrões de prompt/IA, plataforma n8n, pitfalls reais |
| `memory/` | regras-ouro empíricas (cicatrizes de produção) — leia o `MEMORY.md` como índice |
| `memory/learned/` | aprendizados auto-registrados do SEU n8n (falhas viradas em regra) — leia antes de mexer num fluxo que já falhou |
| `rules/n8n-governance.md` | regras de mutação: backup→commit→mutate, naming, error-trigger, native-first MCP |

## Tradução de vocabulário (importante)

O conhecimento embarcado foi destilado de um ambiente multi-agente. Neste bundle **não existem** os
agentes `@dev`, `@architect`, `@sm`, `@po`, `@pm`, `@devops`. Onde as memórias os mencionam, traduza:

| Texto original | Aqui significa |
|----------------|----------------|
| "delegar para @dev / @architect" | **você (o assistente)** faz, seguindo as regras |
| "handoff para @devops (push/deploy/Railway)" | **operação sensível**: pare e confirme com o usuário |
| "@sm/@po/stories/epics/story-draft" | o fluxo de trabalho do operador — não há cerimônia AIOX aqui |

A lição por trás de cada regra continua válida — só o "quem executa" muda para "você + confirmação do usuário".

## Credenciais (dois segredos DISTINTOS — não confundir)

- **N8N_URL** = endereço da sua instância n8n (o provisionamento devolveu, ex: `https://xxx.up.railway.app`).
- **N8N_TOKEN** = a **API key do n8n** — gere em `<N8N_URL>/settings/api`. **NÃO é o token da Railway.**

Ambos vivem em `.claude/settings.local.json` (bloco `env`), nunca versionados. Antes de operar, valide:
`bash .claude/hooks/n8n-check.sh` (testa instância + token).

## Convenções canônicas (prevalecem sobre `rules/` e `memory/`)

- Backups de workflow: `workflows/backups/<id>__<slug>__<UTC>.json`
- Audit log: `docs/n8n-ops-log/<data>-ops-log.md`
- O agente é o slash **`/n8n-ops`**. Este bundle **não tem `squads/`** nem agentes AIOX. Onde `rules/`
  ou `memory/` citarem `squads/n8n-ops/` ou outros agentes, vale o que está descrito aqui.

## Regras não-negociáveis

1. **Backup antes de modificar** qualquer workflow/credencial.
2. **Validação só conta se for E2E real** — SDK/pin dão falso positivo.
3. **Integração de risco testa isolada** (cópia roteada por número de teste) antes de tocar produção.
4. **Push/deploy é sensível** — sempre confirmar com o usuário.
5. **Auto-aprendizado** — toda falha de teste/execução é capturada; após consertar, rode `/aprender` (vira regra em `memory/learned/`). Leia `memory/learned/` antes de mexer num fluxo que já falhou.
