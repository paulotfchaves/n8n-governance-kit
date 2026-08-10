# Pareto Cubed Diagnosis — product scope

> Decision record. Source: analysis of reference repos (client A + client B) (2026-06-16).
> Method: Pareto Cubed (0.8% brilliance → ~51% of value; 4% → ~64%; 20% → ~80%; 80% → discard).

## Central thesis

The irreplaceable value is **not** the provisioner, nor the agent — both are reproducible (they fail
the Uniqueness test). It is the **battle-hardened operational knowledge**: impossible to copy without
having suffered through the build. That is the 0.8%.

## The four zones

### 🔥 0.8% — Brilliance (~51%) → PROTECT, this is the product core
- 18 empirical golden-rule memories (`memory/*.md`)
- Isaque v2 pitfalls (16 KB) — `reference_n8n_known_pitfalls_isaque_v2`
- Flow creation discipline: **isolated test routed by test number → replay with real payload → backup → prod**
- "Only real E2E counts" rule (SDK validation gives false positives)

### 💎 4% — Excellence (~64%) → embodies brilliance in an agent
- **Nova / n8n-ops** agent: risk classification, approval gate, backup-before-modify, audit, rollback
- Governance rules: snapshot→commit→mutate, naming, mandatory error-trigger, native-first MCP
- Distilled KB (~3k lines): Z-API, Nuvemshop, Correios, OpenAI + prompt/hallucination/tool-design patterns

### 🚀 20% — Impact (~80%) → makes the product INSTALLABLE by a non-technical user
- Generic provisioning engine (infra/env/dns/verify phases) — source: private reference repo
- IMPORT-SPEC + ID-remap (plants a starter without hardcoded IDs)
- Zero-secret MCP switching (`.mcp.json` + envvars)
- 6 n8n skills + tech-search + onboarding worker

### 💩 80% — Discard (~20%) → out of MVP
- 15 non-n8n AIOX squads · OAuth/Nexo/FAQ Nuvemshop · phase-zapi WhatsApp
- Auto-trigger orchestrator (Phase D) · Constitution/L1-L4/deny-rules AIOX · multi-secret SOPS · analysis scripts

## Operator decisions (2026-06-16)

| Fork | Decision |
|------|----------|
| Onboarding | web shell + **worker** intermediary (token in-flight only, never persisted) |
| Starter | **Template catalog** — v1 with 1 golden (Isaque) + documented slot (curated) |
| Knowledge | **Annotated surgical sanitization**: removes only sensitive data, preserves context, marks `sanitized: true` |
| Platform | **Claude Code first**; Codex later (`.mcp.json` is already cross-tool) |
