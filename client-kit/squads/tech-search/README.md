# tech-search — busca de tecnologia para integração de fluxos

> Status: **esqueleto**. Reaproveitamento quase as-is da skill `tech-search` existente.

## Propósito no produto

Quando o leigo (ou o n8n-ops) precisa integrar uma tecnologia nova num fluxo (uma API, um serviço,
um nó), o tech-search pesquisa, avalia e documenta as opções — sem o leigo precisar saber pesquisar.

## Origem

Skill `tech-search` (WebSearch + WebFetch + workers Haiku; pipeline Query → Decompose → Parallel
Search → Evaluate → Synthesize → Document; salva em `docs/research/`). Copiar o `SKILL.md` + scripts;
remover qualquer dependência AIOX-específica.

## Pendência

Verificar zero acoplamento com `.aiox-core/` antes de empacotar.
