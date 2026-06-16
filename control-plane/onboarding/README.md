# onboarding — coleta do leigo (index.html + worker)

> Status: **esqueleto**. Decisão do operador: **index.html + worker intermediário** (não browser-direto).

## Fluxo

```
index.html (estático)
   │  leigo preenche: nome do cliente + Railway access-token
   ▼
POST → worker (Cloudflare/edge)        ← token NUNCA vai pro browser-storage
   │  valida token, marca job "requested"
   ▼
dispara provisioner (control-plane)    ← token in-flight, usar e descartar
   │
   ▼
poll de status → UI mostra progresso (infra → dns → import → ready)
```

## Reaproveitar do cliente-b

- **Padrão** do `nuvemshop-app/` (Cloudflare Worker): contrato `status=requested` → motor → `provision-status` push/poll.
- **Descartar** a parte Nuvemshop (OAuth, coleta de produtos, Nexo iframe, FAQ). A casca aqui é genérica:
  só coleta token + nome e mostra progresso.

## Regra de segurança (não-negociável)

Token Railway do cliente: **só in-flight**. Nunca persistir em KV/DB/log. Usar para provisionar, descartar.
Senão você vira passivo de segurança dos tokens de todos os clientes.
