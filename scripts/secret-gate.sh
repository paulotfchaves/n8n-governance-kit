#!/usr/bin/env bash
# secret-gate.sh — gate de segredo para o repo equipe-invisivel
# Roda no repo inteiro (não por pasta — o gate por-pasta falhou 2x).
# Três varreduras; exit 0 só com as três vazias.
# Uso: bash scripts/secret-gate.sh

set -euo pipefail

REPO_ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$REPO_ROOT"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

FAIL=0
SCAN1_HITS=""
SCAN2_HITS=""
SCAN3_HITS=""

echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║              GATE DE SEGREDO — equipe-invisivel              ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""

# ─── Varredura 1: segredos em arquivos versionados ───────────────────────────
echo "▶  Varredura 1 — segredos em arquivos rastreados pelo git"
echo "   Padrões: sk-*, ghp_*, xoxb-* (real), JWT (eyJ*.*.*),"
echo "            postgres://user:pass@host, telefone 55XXXXXXXXXX"
echo ""

# Coleta arquivos rastreados exceto *.env.example e o próprio script (que contém os padrões literais)
SCAN_FILES() {
  git ls-files | grep -v '\.env\.example$' | grep -v 'scripts/secret-gate\.sh$'
}

# Padrão 1a: sk- com 20+ chars alfanuméricos (real; não placeholder "sk-...")
HITS_SK=$(SCAN_FILES | xargs grep -rnE 'sk-[A-Za-z0-9]{20,}' 2>/dev/null || true)

# Padrão 1b: GitHub token real (ghp_ + 36 chars)
HITS_GHP=$(SCAN_FILES | xargs grep -rnE 'ghp_[A-Za-z0-9]{36,}' 2>/dev/null || true)

# Padrão 1c: Slack token real (xoxb- + 30+ alfanumérico, não placeholder "xoxb-...", "xoxb-new-...", "xoxb-your-token", "xoxb-new-token")
HITS_XOXB=$(SCAN_FILES | xargs grep -rnE 'xoxb-[A-Za-z0-9]{30,}' 2>/dev/null || true)

# Padrão 1d: JWT real (eyJ com dois pontos, mínimo 50 chars totais com os separadores)
# Excluímos: strings de integridade npm (sha256-/sha512- eyJ), strings truncadas com "..."
HITS_JWT=$(SCAN_FILES | \
  xargs grep -rnE 'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.' 2>/dev/null | \
  grep -v 'sha256-\|sha512-\|"integrity"' | \
  grep -v '\.\.\.' || true)

# Padrão 1e: postgres:// com credenciais reais (user:pass@host — não localhost, não user:pass placeholder)
# Excluímos: localhost, "user:pass", "postgres:test@localhost"
HITS_PG=$(SCAN_FILES | \
  xargs grep -rnE 'postgres://[^:@\s]{2,}:[^@\s]{4,}@[^/\s]+' 2>/dev/null | \
  grep -v 'localhost\|127\.0\.0\.1\|user:pass\|postgres:test' || true)

# Padrão 1f: telefone brasileiro 55 + 11 dígitos com word-boundary
# Excluímos: números genéricos documentados (5511999999999, 5511955550000) e sanitization-protocol
HITS_PHONE=$(git ls-files | grep -v '\.env\.example$' | grep -v 'scripts/secret-gate\.sh$' | grep -v 'sanitization-protocol' | \
  xargs grep -rnE '\b55[0-9]{11}\b' 2>/dev/null | \
  grep -v '5511999999999\|5511955550000' || true)

SCAN1_HITS=$(printf '%s\n%s\n%s\n%s\n%s\n%s' \
  "$HITS_SK" "$HITS_GHP" "$HITS_XOXB" "$HITS_JWT" "$HITS_PG" "$HITS_PHONE" | \
  grep -v '^$' | sort -u || true)

if [ -z "$SCAN1_HITS" ]; then
  echo -e "   ${GREEN}✅ VAZIA — nenhum segredo encontrado${NC}"
else
  echo -e "   ${RED}❌ ACHADOS (arquivo:linha):${NC}"
  echo "$SCAN1_HITS" | sed 's/^/      /'
  FAIL=1
fi

echo ""

# ─── Varredura 2: marcas de cliente e domínio do autor ───────────────────────
echo "▶  Varredura 2 — marcas de cliente / domínio do autor em arquivos rastreados"
echo "   Padrões: cliente-a, cliente/cliente, \bdgk\b, cliente-c, the-erp,"
echo "            agency, <SEU-DOMINIO-SLUG>, <CONTA-CLOUDFLARE>"
echo ""

# Case-insensitive; \b em dgk para evitar base64 falso-positivo
# Excluímos o próprio script do gate (contém os padrões literais como strings de busca)
SCAN2_HITS=$(git ls-files | grep -v '\.env\.example$' | grep -v 'scripts/secret-gate\.sh$' | \
  xargs grep -rniE 'cliente-a|cliente|drag[aã]o|\bdgk\b|cliente-c|the-erp|agency|<SEU-DOMINIO-SLUG>|<CONTA-CLOUDFLARE>' 2>/dev/null | \
  grep -v '^Binary' | sort -u || true)

if [ -z "$SCAN2_HITS" ]; then
  echo -e "   ${GREEN}✅ VAZIA — nenhuma marca encontrada${NC}"
else
  echo -e "   ${RED}❌ ACHADOS (arquivo:linha):${NC}"
  echo "$SCAN2_HITS" | sed 's/^/      /'
  FAIL=1
fi

echo ""

# ─── Varredura 3: segredos E marcas no histórico git ─────────────────────────
echo "▶  Varredura 3 — segredos e marcas no histórico git (git log --all -p)"
echo "   Padrões: mesmos das varreduras 1 e 2 aplicados ao diff completo do histórico."
echo "   NOTA: num repo-fonte, esta varredura FALHA antes de git filter-repo."
echo "   O CI do repo público (pós filter-repo) terá as três variedades vazias."
echo ""

# Segredos no histórico (mesmos padrões da varredura 1)
SCAN3_SECRETS=$(git log --all -p 2>/dev/null | \
  grep -E '^[+]' | \
  grep -v '^+++' | \
  grep -E 'sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{36,}|xoxb-[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.' | \
  grep -v 'sha256-\|sha512-\|"integrity"\|\.\.\.' | \
  head -50 || true)

# Marcas no histórico (mesmos padrões da varredura 2)
SCAN3_BRANDS=$(git log --all -p 2>/dev/null | \
  grep -E '^[+]' | \
  grep -v '^+++' | \
  grep -iE 'cliente-a|cliente|drag[aã]o|\bdgk\b|cliente-c|the-erp|agency|<SEU-DOMINIO-SLUG>|<CONTA-CLOUDFLARE>' | \
  head -50 || true)

SCAN3_HITS=$(printf '%s\n%s' "$SCAN3_SECRETS" "$SCAN3_BRANDS" | grep -v '^$' | head -60 || true)

if [ -z "$SCAN3_HITS" ]; then
  echo -e "   ${GREEN}✅ VAZIA — nenhum segredo ou marca no histórico${NC}"
else
  echo -e "   ${YELLOW}⚠  ACHADOS no histórico (esperado no repo-fonte, pré filter-repo):${NC}"
  echo "$SCAN3_HITS" | sed 's/^/      /' | head -20
  SCAN3_COUNT=$(echo "$SCAN3_HITS" | grep -c '.' || echo "0")
  echo "   (${SCAN3_COUNT} linha(s) — histórico será reescrito com git filter-repo no espelho de publicação)"
  FAIL=1
fi

echo ""
echo "────────────────────────────────────────────────────────────────"

# ─── Resultado final ─────────────────────────────────────────────────────────
if [ $FAIL -eq 0 ]; then
  echo -e "${GREEN}✅ GATE PASSOU — as três varreduras estão vazias${NC}"
  echo ""
  exit 0
else
  echo -e "${RED}❌ GATE FALHOU${NC}"
  [ -n "$SCAN1_HITS" ] && echo -e "   ${RED}→ Varredura 1 (segredos em arquivos) tem achados${NC}"
  [ -n "$SCAN2_HITS" ] && echo -e "   ${RED}→ Varredura 2 (marcas de cliente) tem achados${NC}"
  [ -n "$SCAN3_HITS" ] && echo -e "   ${YELLOW}→ Varredura 3 (histórico) tem achados — normal no repo-fonte (pre filter-repo)${NC}"
  echo ""
  exit 1
fi
