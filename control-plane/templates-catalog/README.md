# templates-catalog — starter catalog

> Operator decision: **catalog**. Curation veto applied: v1 launches with **1 golden + one documented slot**,
> not 5 templates. The catalog is a shelf; it does not need to start full.

## v1

| Template | Status | Origin |
|----------|--------|--------|
| `isaque-v1/` | **golden** (sanitize via IMPORT-SPEC) | reference repos (client A / client B) |
| `_slot-vazio` | documented, not implemented | — |

## Gate to add template N

Each new template is added **only** after:
1. Passing through the sanitization protocol (`docs/sanitization-protocol.md`)
2. A mechanical IMPORT-SPEC (zero hardcoded IDs, automatic ID-remap)
3. A real E2E smoke test (rule: SDK validation does not count — only real E2E)

## Why not 5 at once

Maintaining 5 sanitized IMPORT-SPECs is debt paid on every update. Curation > Volume.
