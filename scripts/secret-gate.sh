#!/usr/bin/env bash
# secret-gate.sh — gate de segredo para o repo equipe-invisivel
# Roda no repo inteiro (não por pasta — o gate por-pasta falhou 2x).
# Três varreduras; exit 0 só com as três vazias.
# Exit codes: 0 = limpo | 1 = achados | 2 = ERRO DE VARREDURA (gate não olhou)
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

# ─── Helper: lista de arquivos rastreados (NUL-delimited) ────────────────────
# Devolve os paths via stdout; falha com exit não-zero se git ls-files falhar.
TRACKED_FILES_NUL() {
  git ls-files -z | \
    grep -z -v '\.env\.example$' | \
    grep -z -v 'scripts/secret-gate\.sh$'
}

# ─── Helper: grep seguro sobre arquivos rastreados ───────────────────────────
# Distingue três desfechos e devolve o resultado via variável de retorno:
#
#   GREP_FILES_RESULT=""   → varredura LIMPA (sem matches, sem erro)
#   GREP_FILES_RESULT="…"  → ACHADOS
#   GREP_FILES_ERROR="…"   → ERRO DE VARREDURA (nunca reportar como limpo)
#
# Uso: GREP_FILES <pipe_extra|NONE> <grep_args...>
# O primeiro arg é um pipeline shell extra (avaliado via eval), ou "NONE".
GREP_FILES_RESULT=""
GREP_FILES_ERROR=""

GREP_FILES() {
  GREP_FILES_RESULT=""
  GREP_FILES_ERROR=""

  local extra="$1"; shift
  local tmpout; tmpout=$(mktemp)
  local tmperr; tmperr=$(mktemp)
  local tmpfiles; tmpfiles=$(mktemp)

  # 1. Obter lista de arquivos
  local files_exit=0
  TRACKED_FILES_NUL > "$tmpfiles" 2>"$tmperr" || files_exit=$?
  if [ $files_exit -ne 0 ]; then
    GREP_FILES_ERROR="git ls-files falhou (exit $files_exit): $(cat "$tmperr")"
    rm -f "$tmpout" "$tmperr" "$tmpfiles"
    return 0
  fi

  # 2. Rodar grep
  local grep_exit=0
  if [ "$extra" = "NONE" ]; then
    xargs -0 -r grep "$@" < "$tmpfiles" > "$tmpout" 2>"$tmperr" || grep_exit=$?
  else
    xargs -0 -r grep "$@" < "$tmpfiles" 2>"$tmperr" | eval "$extra" > "$tmpout" || grep_exit=$?
  fi

  local stderr_content
  stderr_content=$(cat "$tmperr")
  rm -f "$tmperr" "$tmpfiles"

  # 3. Classificar resultado — SINAL CONFIÁVEL É O STDERR, NÃO O EXIT CODE.
  # `xargs -0 grep` devolve 123 quando o grep não acha nada (grep exit 1) — indistinguível
  # de erro pelo código, e o comportamento diverge entre BSD (macOS) e GNU (Ubuntu/CI). Já um
  # erro real de varredura (permission denied, no such file, I/O, regex inválido, grep ausente)
  # SEMPRE escreve em stderr. Uma varredura limpa — com ou sem matches — tem stderr vazio.
  # Portanto: stderr não-vazio ⇒ ERRO DE VARREDURA (o gate não conseguiu olhar tudo);
  # stderr vazio ⇒ limpo, e os matches (se houver) já estão em stdout. Assim "erro nunca
  # passa por limpo" continua valendo, sem falso-erro no exit 123 do xargs.
  if [ -n "$stderr_content" ]; then
    GREP_FILES_ERROR="erro de varredura (stderr não-vazio): $stderr_content"
    rm -f "$tmpout"
    return 0
  fi

  # stderr vazio: exit 0 (matches) ou 1/123 (sem matches) — todos OK
  GREP_FILES_RESULT=$(cat "$tmpout")
  rm -f "$tmpout"
  return 0
}

# ─── Varredura 1: segredos em arquivos versionados ───────────────────────────
echo "▶  Varredura 1 — segredos em arquivos rastreados pelo git"
echo "   Padrões: sk-*, ghp_*, xoxb-* (real), JWT (eyJ*.*.*),  "
echo "            postgres://user:pass@host, telefone 55XXXXXXXXXX"
echo ""

SCAN1_ERRORS=()

# Padrão 1a: sk- com 20+ chars alfanuméricos
GREP_FILES NONE -rnE 'sk-[A-Za-z0-9]{20,}'
HITS_SK="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("varredura 1a (sk-): $GREP_FILES_ERROR")

# Padrão 1b: GitHub token real (ghp_ + 36 chars)
GREP_FILES NONE -rnE 'ghp_[A-Za-z0-9]{36,}'
HITS_GHP="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("varredura 1b (ghp_): $GREP_FILES_ERROR")

# Padrão 1c: Slack token real (xoxb- + 30+ alfanumérico)
GREP_FILES NONE -rnE 'xoxb-[A-Za-z0-9]{30,}'
HITS_XOXB="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("varredura 1c (xoxb-): $GREP_FILES_ERROR")

# Padrão 1d: JWT real
GREP_FILES "grep -v 'sha256-\|sha512-\|\"integrity\"' | grep -v '\.\.\.'" \
    -rnE 'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.'
HITS_JWT="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("varredura 1d (JWT): $GREP_FILES_ERROR")

# Padrão 1e: postgres:// com credenciais reais
GREP_FILES "grep -v 'localhost\|127\.0\.0\.1\|user:pass\|postgres:test'" \
    -rnE 'postgres://[^:@\s]{2,}:[^@\s]{4,}@[^/\s]+'
HITS_PG="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("varredura 1e (postgres://): $GREP_FILES_ERROR")

# Padrão 1f: telefone brasileiro — lista separada sem sanitization-protocol
HITS_PHONE=""
PHONE_ERR=$(mktemp); PHONE_OUT=$(mktemp); PHONE_EXIT=0
git ls-files -z | \
  grep -z -v '\.env\.example$' | \
  grep -z -v 'scripts/secret-gate\.sh$' | \
  grep -z -v 'sanitization-protocol' | \
  xargs -0 -r grep -rnE '\b55[0-9]{11}\b' 2>"$PHONE_ERR" | \
  grep -v '5511999999999\|5511955550000' > "$PHONE_OUT" || PHONE_EXIT=$?

PHONE_STDERR=$(cat "$PHONE_ERR"); rm -f "$PHONE_ERR"
# Erro real emite stderr; xargs devolve 123 sem stderr quando grep não acha nada (portável).
if [ -n "$PHONE_STDERR" ]; then
  SCAN1_ERRORS+=("varredura 1f (telefone): erro de varredura (stderr): $PHONE_STDERR")
else
  HITS_PHONE=$(cat "$PHONE_OUT")
fi
rm -f "$PHONE_OUT"

SCAN1_HITS=$(printf '%s\n%s\n%s\n%s\n%s\n%s' \
  "$HITS_SK" "$HITS_GHP" "$HITS_XOXB" "$HITS_JWT" "$HITS_PG" "$HITS_PHONE" | \
  grep -v '^$' | sort -u || true)

if [ ${#SCAN1_ERRORS[@]} -gt 0 ]; then
  echo -e "   ${RED}💥 ERRO DE VARREDURA 1 — gate não pode confirmar limpeza:${NC}"
  for e in "${SCAN1_ERRORS[@]}"; do echo "      $e"; done
  FAIL=1
elif [ -z "$SCAN1_HITS" ]; then
  echo -e "   ${GREEN}✅ VAZIA — nenhum segredo encontrado${NC}"
else
  echo -e "   ${RED}❌ ACHADOS (arquivo:linha):${NC}"
  echo "$SCAN1_HITS" | sed 's/^/      /'
  FAIL=1
fi

echo ""

# ─── Varredura 2: marcas de cliente e domínio do autor ───────────────────────
echo "▶  Varredura 2 — marcas de cliente / domínio do autor em arquivos rastreados"
echo "   Padrões: kimonosdragao, dragao/dragão, \bdgk\b, esstorini, nibo,"
echo "            xflow, paulostark, siriuswebcreative,"
echo "            g[eê]nio-da-loja, siriustrack, cofounder.ia.br, control-service-production-ce70"
echo ""

SCAN2_TMP=$(mktemp); SCAN2_ERR=$(mktemp); SCAN2_EXIT=0
git ls-files -z | \
  grep -z -v '\.env\.example$' | \
  grep -z -v 'scripts/secret-gate\.sh$' | \
  xargs -0 -r grep -niE \
    'kimonosdragao|dragao|drag[aã]o|\bdgk\b|esstorini|nibo|xflow|paulostark|siriuswebcreative|g[e\xea]nio[-_. ]?da[-_. ]?loja|siriustrack|cofounder\.ia\.br|control-service-production-ce70' \
  2>"$SCAN2_ERR" | \
  grep -v '^Binary' | sort -u > "$SCAN2_TMP" || SCAN2_EXIT=$?

SCAN2_STDERR=$(cat "$SCAN2_ERR"); rm -f "$SCAN2_ERR"
SCAN2_ERROR=""
# Erro real emite stderr; xargs devolve 123 sem stderr quando grep não acha nada (portável).
if [ -n "$SCAN2_STDERR" ]; then
  SCAN2_ERROR="erro de varredura (stderr): $SCAN2_STDERR"
fi
SCAN2_HITS=$(cat "$SCAN2_TMP"); rm -f "$SCAN2_TMP"

if [ -n "$SCAN2_ERROR" ]; then
  echo -e "   ${RED}💥 ERRO DE VARREDURA 2 — gate não pode confirmar limpeza: ${SCAN2_ERROR}${NC}"
  FAIL=1
elif [ -z "$SCAN2_HITS" ]; then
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

SCAN3_ERROR=""
GITLOG_OUT=$(mktemp); GITLOG_ERR=$(mktemp)
GITLOG_EXIT=0
# Exclui o próprio gate do diff do histórico: ele carrega as marcas como padrões
# de busca (não como dado vazado), igual às varreduras 1 e 2 já fazem no estado atual.
git log --all -p -- . ':(exclude)scripts/secret-gate.sh' 2>"$GITLOG_ERR" > "$GITLOG_OUT" || GITLOG_EXIT=$?
GITLOG_STDERR=$(cat "$GITLOG_ERR"); rm -f "$GITLOG_ERR"

if [ $GITLOG_EXIT -ne 0 ]; then
  SCAN3_ERROR="git log --all -p falhou (exit $GITLOG_EXIT): $GITLOG_STDERR"
elif [ ! -s "$GITLOG_OUT" ]; then
  # Saída vazia em repo-fonte = shallow clone ou erro silencioso
  SCAN3_ERROR="git log --all -p devolveu saída vazia — possível shallow clone ou erro de I/O"
fi

if [ -n "$SCAN3_ERROR" ]; then
  echo -e "   ${RED}💥 ERRO DE VARREDURA 3 — gate não pode confirmar limpeza: ${SCAN3_ERROR}${NC}"
  rm -f "$GITLOG_OUT"
  FAIL=1
else
  # Segredos no histórico (mesmos padrões da varredura 1)
  SCAN3_SECRETS=$(grep -E '^[+]' "$GITLOG_OUT" | \
    grep -v '^+++' | \
    grep -E 'sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{36,}|xoxb-[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.' | \
    grep -v 'sha256-\|sha512-\|"integrity"\|\.\.\.' | \
    head -50 || true)

  # Marcas no histórico (mesmos padrões da varredura 2)
  SCAN3_BRANDS=$(grep -E '^[+]' "$GITLOG_OUT" | \
    grep -v '^+++' | \
    grep -iE 'kimonosdragao|dragao|drag[aã]o|\bdgk\b|esstorini|nibo|xflow|paulostark|siriuswebcreative' | \
    head -50 || true)

  rm -f "$GITLOG_OUT"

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
fi

echo ""
echo "────────────────────────────────────────────────────────────────"

# ─── Resultado final ─────────────────────────────────────────────────────────
SCAN_ERROR_ANY=0
{ [ ${#SCAN1_ERRORS[@]} -gt 0 ] || [ -n "$SCAN2_ERROR" ] || [ -n "$SCAN3_ERROR" ]; } && SCAN_ERROR_ANY=1

if [ $FAIL -eq 0 ]; then
  echo -e "${GREEN}✅ GATE PASSOU — as três varreduras estão vazias${NC}"
  echo ""
  exit 0
else
  echo -e "${RED}❌ GATE FALHOU${NC}"
  [ ${#SCAN1_ERRORS[@]} -gt 0 ]                            && echo -e "   ${RED}→ Varredura 1 (segredos): ERRO DE VARREDURA${NC}"
  [ ${#SCAN1_ERRORS[@]} -eq 0 ] && [ -n "$SCAN1_HITS" ]   && echo -e "   ${RED}→ Varredura 1 (segredos em arquivos) tem achados${NC}"
  [ -n "$SCAN2_ERROR" ]                                    && echo -e "   ${RED}→ Varredura 2 (marcas): ERRO DE VARREDURA${NC}"
  [ -z "$SCAN2_ERROR" ] && [ -n "$SCAN2_HITS" ]           && echo -e "   ${RED}→ Varredura 2 (marcas de cliente) tem achados${NC}"
  [ -n "$SCAN3_ERROR" ]                                    && echo -e "   ${RED}→ Varredura 3 (histórico): ERRO DE VARREDURA${NC}"
  [ -z "$SCAN3_ERROR" ] && [ -n "$SCAN3_HITS" ]           && echo -e "   ${YELLOW}→ Varredura 3 (histórico) tem achados — normal no repo-fonte (pre filter-repo)${NC}"
  echo ""
  if [ $SCAN_ERROR_ANY -eq 1 ]; then
    echo -e "   ${RED}exit 2 — ERRO DE VARREDURA: o gate NÃO conseguiu olhar tudo (≠ achado)${NC}"
    exit 2
  fi
  exit 1
fi
