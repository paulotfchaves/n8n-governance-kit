---
description: Aplica uma mudança com segurança — fluxo isolado (duplicar→testar→backup→promover) ou completo (direto, só p/ trivial).
argument-hint: "[workflow id ou nome] [o que mudar]"
---

# 🚦 /promover — mudar produção sem quebrar

Toda mudança em workflow ativo passa por aqui. A Nova **sempre pergunta** qual fluxo usar:

- **Isolado** (padrão, recomendado): testa numa cópia, só promove com 100% de aprovação. Produção fica intacta até o fim.
- **Completo**: aplica direto em produção. Só para mudança trivial e reversível (ex: ajustar um texto), com confirmação.

## Fluxo isolado (a Nova segue isto)

1. **Backup** do workflow de produção atual → `workflows/backups/<id>__pre-promocao__<UTC>.json` (o hook `auto-backup.sh` já faz no update; faça explícito aqui também).
2. **Duplicar**: crie uma cópia do workflow (`[Teste] <nome>`), **inativa**, tag `status:test`.
3. **Isolar**: roteie a cópia por um identificador de teste (número/rota de teste) — produção **não** recebe nada da cópia.
4. **Testar até 100%**: aplique a mudança na cópia; valide com **pinned data** (`prepare_test_pin_data` + `test_workflow`) e depois com **payload real** (validação só conta E2E real). Itere até verde.
5. **Promover**: só com 100% → aplique a mudança no workflow de produção (`mcp__n8n-native__update_workflow`, gate `ask`), garanta `settings.errorWorkflow` anexado, tag `status:prod`.
6. **Limpar + logar**: arquive/remova a cópia de teste; registre no audit log o que mudou e o caminho do backup.

## Fluxo completo (só trivial)
- Backup → mudança direta em produção (gate `ask`) → confirme o efeito. Sem etapa de cópia.

## Regras
- Pergunte **isolado ou completo** antes de tocar produção. Default = isolado.
- Nunca teste cego no caminho vivo. `delete` não acontece aqui (o harness bloqueia — só pela UI do n8n).
