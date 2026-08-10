# Equipe Invisível

[![CI](https://github.com/paulotfchaves/n8n-governance-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/paulotfchaves/n8n-governance-kit/actions/workflows/ci.yml)

O CI garante: suíte completa (com banco Postgres real, zero skips tolerados) + gate de segredo varrendo arquivos, marcas de cliente e histórico git em todo push.

> Sistema/comunidade **Equipe Invisível** — um time de agentes que opera teu n8n nos bastidores.
> Empacota uma forma **governada** de operar n8n via agentes de IA (Claude Code primeiro; Codex
> depois) e provisiona a infra para um usuário leigo.

## O que é (e o que NÃO é)

Não é "mais um template Railway + n8n". O cano (provisionar n8n) é commodity.
O produto é o **conhecimento operacional cicatrizado** que faz o fluxo do leigo **não quebrar em
produção** — destilado de um build real (Isaque v2) e embalado como guard-rails que o agente aplica
sozinho. Ver `docs/pareto-ao-cubo.md` para o diagnóstico que define o escopo.

## Duas partes

```
control-plane/   → o que VOCÊ (operador) roda para provisionar o cliente
  provisioner/       motor genérico Railway (n8n + postgres + redis)  — base: repo privado de referência
  onboarding/        kit-builder (monta o client-kit) + email-worker (captura license key); o
                     provision roda via control-service
  templates-catalog/ catálogo de starters; v1 = 1 golden (Isaque) + slot documentado

client-kit/      → o que o LEIGO recebe no ambiente n8n provisionado dele
  .mcp.json          MCP n8n-native + n8n-api, zero-secret (envvars)
  .claude/           skills (6 skills n8n + tech-search), settings, commands, hooks
  knowledge/         KB destilada e SANITIZADA (APIs, patterns, platforms, pitfalls)
  rules/             governança de criação de fluxo (n8n-governance)
  memory/            18 regras-ouro empíricas, sanitizadas

docs/            → arquitetura, diagnóstico Pareto, protocolo de sanitização
_staging/        → scratch gitignored (não versiona segredo)
```

## Princípio-guia

> **0,8% produz 51%. O 0,8% é a cicatriz, não o cano.** — Curadoria > Volume.

---

## Testes

```bash
npm install --prefix control-plane/control-service  # obrigatório no clone limpo — instala dependências do control-service
npm test
```

## Para quem forka e opera o próprio provisionador

### Requisito de domínio (antes de instalar qualquer coisa)

A captura automática da license key da community edition exige **um domínio seu** com Cloudflare Email Routing e uma regra catch-all `*@<SEU-DOMINIO>` apontando para o Worker de captura. Essa regra é criada no dashboard da Cloudflare — não há binding declarativo no repo; nenhum arquivo `wrangler.jsonc` faz isso por você.

Sem esse domínio, o provisionamento **funciona**: o n8n sobe, o owner é criado, as API keys são mintadas e o kit é entregue ao usuário. O que não acontece é a ativação da licença — a fase reporta `skipped` e `pollLicenseKey` gasta ~150s tentando antes de desistir.

Dedique um domínio exclusivamente para isso. O catch-all intercepta **todo** e-mail do domínio e entrega apenas ao Worker, sem reencaminhar — não use um domínio onde você recebe e-mail de verdade.

### Privacidade — o que o serviço faz com dado de terceiro

O Account Token da Railway do usuário **nunca é persistido**: vive na closure do job e morre com ela. Não existe coluna para ele em nenhuma das cinco tabelas. Há teste de regressão afirmando isso (`control-plane/control-service/test/test-provision-runner.mjs`, asserções "token Railway NUNCA aparece na identity", "token não vai para persistProvision", "token não vai para o kit").

`provision_requests` guarda **e-mail, nome do projeto e user agent** de cada tentativa — IP não é coletado (a coluna grava NULL). Propósito: o operador vê quantas pessoas usam e quem se interessou. Prazo: retenção configurável em `REQUEST_RETENTION_DAYS` (default 30 dias), com purga automática.

No modo grátis, e-mail e senha do administrador são escolhidos pelo usuário e trocados no n8n ao final. Quando a troca completa, nenhuma senha é gravada e o e-mail é apagado da linha de `provisions` logo após a conclusão. Se a troca falha pela metade, a senha gerada é gravada apenas para ser exibida uma vez na tela final; a retenção `CRED_RETENTION_HOURS` (default 72h) apaga e-mail e senha depois.

Logs de plataforma não recebem e-mail nem o nome cru do projeto — só o slug e IDs de recurso.

O serviço **não envia e-mail** e a instância provisionada **não tem SMTP configurado** — portanto ela não consegue enviar recuperação de senha. Por isso a senha é escolhida pelo usuário.

### Posição sobre a licença do n8n

A community edition do n8n é distribuída sob **Sustainable Use License** (fair-code) — **não** é open source.

Este provisionador cria a instância **na conta Railway do próprio cliente**, para **uso interno de negócio dele** — o que a licença permite.

Revender n8n como serviço hospedado por você não é permitido pela licença. Se você for operar as instâncias na sua própria conta e cobrar por acesso, leia a licença antes.

#### A licença fica registrada no alias — comportamento documentado

Durante o provisionamento, o owner do n8n é criado com um endereço gerado no domínio de captura do operador (ex: `slug-abc123@<SEU-DOMINIO>`), porque é assim que a chave da licença é recebida automaticamente via email worker.

Ao final, e-mail e senha do owner passam a ser os que o usuário escolheu — o endereço gerado deixa de dar acesso a qualquer coisa.

A licença community permanece registrada sob aquele endereço gerado. Nada em execução depende disso.

Quem quiser a licença sob o próprio endereço pode registrá-la de novo pelo painel do n8n: a instância, o banco e o servidor são do cliente.

### O que o kit é, e o que ele não é

O kit é um **ponto de partida**, não uma dependência gerenciada. Depois de provisionado, a instância é do cliente e ele a evolui com o Claude Code. Não há mecanismo de atualização automática, e não há um serviço remoto do qual o kit dependa.
