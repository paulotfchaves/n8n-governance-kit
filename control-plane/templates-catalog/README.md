# templates-catalog — catálogo de starters

> Decisão do operador: **catálogo**. Veto de curadoria aplicado: v1 nasce com **1 golden + slot
> documentado**, não 5 templates. Catálogo é a prateleira; não precisa nascer cheia.

## v1

| Template | Status | Origem |
|----------|--------|--------|
| `isaque-v1/` | **golden** (sanitizar via IMPORT-SPEC) | repos de referência (cliente A / cliente B) |
| `_slot-vazio` | documentado, não implementado | — |

## Gate para adicionar template N

Cada novo template entra **só** após:
1. Passar pelo protocolo de sanitização (`docs/sanitization-protocol.md`)
2. IMPORT-SPEC mecânico (zero ID hardcoded, ID-remap automático)
3. Smoke test E2E real (regra: SDK validation não conta — só E2E real)

## Por que não 5 de uma vez

Manter 5 IMPORT-SPECs sanitizados é dívida paga a cada atualização. Curadoria > Volume.
