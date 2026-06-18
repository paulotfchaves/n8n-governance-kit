---
description: Provisiona serviços extras (Postgres, Redis, worker) na SUA conta Railway, quando uma automação precisar.
argument-hint: "[o que a automação precisa, ex: um banco Postgres]"
---

# 🏗️ /infra — infra extra na sua Railway (sob demanda)

Quando uma automação sua precisa de algo **além do n8n** (um banco Postgres pra guardar dados, um Redis pra fila, um worker), a Nova pode criar esse serviço na **sua própria conta Railway** — sem você abrir a Railway.

## Fluxo (a Nova segue isto)

1. **Entender a necessidade.** Confirme o que a automação precisa e por quê (ex: "guardar histórico de pedidos" → Postgres). Não crie infra "às cegas".
2. **Token da Railway via `/credenciais`.** A Nova **não guarda** seu token. Quando precisar, ela pede o **Account Token** da Railway via `/credenciais railway` (você cola local, nunca no chat). Pegue em `railway.com/account/tokens`.
3. **Apresentar o plano (gate 🔴 aprovação).** Antes de criar: mostre **o que** vai criar, **onde** (qual projeto Railway), e o **custo estimado** mensal. Espere o "sim".
4. **Criar + registrar.** Provisione o serviço, devolva os dados de conexão, e registre no audit log o que foi criado (para você saber o que existe e o que custa).
5. **Conectar ao n8n.** Crie a credencial correspondente no n8n (`/credenciais`) pra a automação usar o serviço novo.

## Regras
- Criar/alterar serviço na Railway é **operação sensível** (🔴): sempre apresente efeito + custo + confirme.
- O token Railway vive só na sua máquina (mesma fronteira dos tokens n8n) — nunca é persistido.
- Isto é a infra **do seu day-to-day** (o que suas automações exigem). Não confunda com a infra da Equipe Invisível.
