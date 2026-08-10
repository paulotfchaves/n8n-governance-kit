# Diagnóstico Pareto ao Cubo — escopo do produto

> Registro da decisão. Origem: análise dos repos de referência (cliente A + cliente B) (2026-06-16).
> Método: Pareto ao Cubo (0,8% genialidade → ~51% do valor; 4% → ~64%; 20% → ~80%; 80% → descarte).

## Tese central

O valor insubstituível **não** é o provisionador nem o agente — ambos são reproduzíveis (falham no
teste de Singularidade). É o **conhecimento operacional cicatrizado**: impossível de copiar sem ter
sofrido o build. Esse é o 0,8%.

## As quatro zonas

### 🔥 0,8% — Genialidade (~51%) → PROTEGER, é o núcleo do produto
- 18 memórias golden-rule empíricas (`memory/*.md`)
- Pitfalls Isaque v2 (16 KB) — `reference_n8n_known_pitfalls_isaque_v2`
- Disciplina de criação de fluxo: **teste isolado roteado por nº de teste → replay com payload real → backup → prod**
- Regra "só E2E real conta" (SDK validation dá falso positivo)

### 💎 4% — Excelência (~64%) → encarna a genialidade num agente
- Agente **Nova / n8n-ops**: risk classification, approval gate, backup-before-modify, audit, rollback
- Regras de governança: snapshot→commit→mutate, naming, error-trigger obrigatório, native-first MCP
- KB destilada (~3 k linhas): Z-API, Nuvemshop, Correios, OpenAI + patterns prompt/hallucination/tool-design

### 🚀 20% — Impacto (~80%) → torna o produto INSTALÁVEL pelo leigo
- Motor de provisionamento genérico (fases infra/env/dns/verify) — fonte: repo privado de referência
- IMPORT-SPEC + ID-remap (planta um starter sem IDs hardcoded)
- MCP switching zero-secret (`.mcp.json` + envvars)
- 6 skills n8n + tech-search + onboarding worker

### 💩 80% — Descarte (~20%) → fora do MVP
- 15 squads AIOX não-n8n · OAuth/Nexo/FAQ Nuvemshop · phase-zapi WhatsApp
- Orquestrador auto-trigger (Fase D) · Constitution/L1-L4/deny-rules AIOX · SOPS multi-secret · scripts de análise

## Decisões do operador (2026-06-16)

| Fork | Decisão |
|------|---------|
| Onboarding | casca web + **worker** intermediário (token só in-flight, nunca persistido) |
| Starter | **Catálogo** de templates — v1 com 1 golden (Isaque) + slot documentado (curadoria) |
| Conhecimento | **Sanitização cirúrgica anotada**: remove só o sensível, preserva contexto, marca `sanitized: true` |
| Plataforma | **Claude Code primeiro**; Codex depois (`.mcp.json` já é cross-tool) |
