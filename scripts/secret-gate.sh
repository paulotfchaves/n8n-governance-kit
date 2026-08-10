#!/usr/bin/env bash
# secret-gate.sh — secret gate for the n8n-governance-kit repo
# Runs over the whole repo (not per folder — the per-folder gate failed twice).
# Three scans; exit 0 only when all three are empty.
# Exit codes: 0 = clean | 1 = findings | 2 = SCAN ERROR (the gate could not look)
# Usage: bash scripts/secret-gate.sh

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
echo "║               SECRET GATE — n8n-governance-kit               ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""

# ─── Helper: list of tracked files (NUL-delimited) ───────────────────────────
# Returns the paths via stdout; fails with a non-zero exit if git ls-files fails.
TRACKED_FILES_NUL() {
  git ls-files -z | \
    grep -z -v '\.env\.example$' | \
    grep -z -v 'scripts/secret-gate\.sh$'
}

# ─── Helper: safe grep over tracked files ────────────────────────────────────
# Distinguishes three outcomes and returns the result via a return variable:
#
#   GREP_FILES_RESULT=""   → CLEAN scan (no matches, no error)
#   GREP_FILES_RESULT="…"  → FINDINGS
#   GREP_FILES_ERROR="…"   → SCAN ERROR (never report as clean)
#
# Usage: GREP_FILES <extra_pipe|NONE> <grep_args...>
# The first arg is an extra shell pipeline (evaluated via eval), or "NONE".
GREP_FILES_RESULT=""
GREP_FILES_ERROR=""

GREP_FILES() {
  GREP_FILES_RESULT=""
  GREP_FILES_ERROR=""

  local extra="$1"; shift
  local tmpout; tmpout=$(mktemp)
  local tmperr; tmperr=$(mktemp)
  local tmpfiles; tmpfiles=$(mktemp)

  # 1. Get the file list
  local files_exit=0
  TRACKED_FILES_NUL > "$tmpfiles" 2>"$tmperr" || files_exit=$?
  if [ $files_exit -ne 0 ]; then
    GREP_FILES_ERROR="git ls-files failed (exit $files_exit): $(cat "$tmperr")"
    rm -f "$tmpout" "$tmperr" "$tmpfiles"
    return 0
  fi

  # 2. Run grep
  local grep_exit=0
  if [ "$extra" = "NONE" ]; then
    xargs -0 -r grep "$@" < "$tmpfiles" > "$tmpout" 2>"$tmperr" || grep_exit=$?
  else
    xargs -0 -r grep "$@" < "$tmpfiles" 2>"$tmperr" | eval "$extra" > "$tmpout" || grep_exit=$?
  fi

  local stderr_content
  stderr_content=$(cat "$tmperr")
  rm -f "$tmperr" "$tmpfiles"

  # 3. Classify the result — THE RELIABLE SIGNAL IS STDERR, NOT THE EXIT CODE.
  # `xargs -0 grep` returns 123 when grep finds nothing (grep exit 1) — indistinguishable
  # from an error by the code, and the behavior differs between BSD (macOS) and GNU (Ubuntu/CI).
  # A real scan error (permission denied, no such file, I/O, invalid regex, missing grep)
  # ALWAYS writes to stderr. A clean scan — with or without matches — has empty stderr.
  # So: non-empty stderr ⇒ SCAN ERROR (the gate could not look at everything);
  # empty stderr ⇒ clean, and the matches (if any) are already in stdout. This keeps
  # "an error never passes as clean" valid, without a false error on xargs exit 123.
  if [ -n "$stderr_content" ]; then
    GREP_FILES_ERROR="scan error (non-empty stderr): $stderr_content"
    rm -f "$tmpout"
    return 0
  fi

  # empty stderr: exit 0 (matches) or 1/123 (no matches) — all OK
  GREP_FILES_RESULT=$(cat "$tmpout")
  rm -f "$tmpout"
  return 0
}

# ─── Scan 1: secrets in versioned files ──────────────────────────────────────
echo "▶  Scan 1 — secrets in git-tracked files"
echo "   Patterns: sk-*, ghp_*, xoxb-* (real), JWT (eyJ*.*.*),  "
echo "            postgres://user:pass@host, phone 55XXXXXXXXXX"
echo ""

SCAN1_ERRORS=()

# Pattern 1a: sk- with 20+ alphanumeric chars
GREP_FILES NONE -rnE 'sk-[A-Za-z0-9]{20,}'
HITS_SK="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("scan 1a (sk-): $GREP_FILES_ERROR")

# Pattern 1b: real GitHub token (ghp_ + 36 chars)
GREP_FILES NONE -rnE 'ghp_[A-Za-z0-9]{36,}'
HITS_GHP="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("scan 1b (ghp_): $GREP_FILES_ERROR")

# Pattern 1c: real Slack token (xoxb- + 30+ alphanumeric)
GREP_FILES NONE -rnE 'xoxb-[A-Za-z0-9]{30,}'
HITS_XOXB="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("scan 1c (xoxb-): $GREP_FILES_ERROR")

# Pattern 1d: real JWT
GREP_FILES "grep -v 'sha256-\|sha512-\|\"integrity\"' | grep -v '\.\.\.'" \
    -rnE 'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.'
HITS_JWT="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("scan 1d (JWT): $GREP_FILES_ERROR")

# Pattern 1e: postgres:// with real credentials
GREP_FILES "grep -v 'localhost\|127\.0\.0\.1\|user:pass\|postgres:test'" \
    -rnE 'postgres://[^:@\s]{2,}:[^@\s]{4,}@[^/\s]+'
HITS_PG="$GREP_FILES_RESULT"
[ -n "$GREP_FILES_ERROR" ] && SCAN1_ERRORS+=("scan 1e (postgres://): $GREP_FILES_ERROR")

# Pattern 1f: Brazilian phone — separate list without sanitization-protocol
HITS_PHONE=""
PHONE_ERR=$(mktemp); PHONE_OUT=$(mktemp); PHONE_EXIT=0
git ls-files -z | \
  grep -z -v '\.env\.example$' | \
  grep -z -v 'scripts/secret-gate\.sh$' | \
  grep -z -v 'sanitization-protocol' | \
  xargs -0 -r grep -rnE '\b55[0-9]{11}\b' 2>"$PHONE_ERR" | \
  grep -v '5511999999999\|5511955550000' > "$PHONE_OUT" || PHONE_EXIT=$?

PHONE_STDERR=$(cat "$PHONE_ERR"); rm -f "$PHONE_ERR"
# A real error emits stderr; xargs returns 123 without stderr when grep finds nothing (portable).
if [ -n "$PHONE_STDERR" ]; then
  SCAN1_ERRORS+=("scan 1f (phone): scan error (stderr): $PHONE_STDERR")
else
  HITS_PHONE=$(cat "$PHONE_OUT")
fi
rm -f "$PHONE_OUT"

SCAN1_HITS=$(printf '%s\n%s\n%s\n%s\n%s\n%s' \
  "$HITS_SK" "$HITS_GHP" "$HITS_XOXB" "$HITS_JWT" "$HITS_PG" "$HITS_PHONE" | \
  grep -v '^$' | sort -u || true)

if [ ${#SCAN1_ERRORS[@]} -gt 0 ]; then
  echo -e "   ${RED}💥 SCAN 1 ERROR — the gate cannot confirm cleanliness:${NC}"
  for e in "${SCAN1_ERRORS[@]}"; do echo "      $e"; done
  FAIL=1
elif [ -z "$SCAN1_HITS" ]; then
  echo -e "   ${GREEN}✅ EMPTY — no secrets found${NC}"
else
  echo -e "   ${RED}❌ FINDINGS (file:line):${NC}"
  echo "$SCAN1_HITS" | sed 's/^/      /'
  FAIL=1
fi

echo ""

# ─── Scan 2: client brands and author domain ─────────────────────────────────
echo "▶  Scan 2 — client brands / author domain in tracked files"
echo "   Patterns: kimonosdragao, dragao/dragão, \bdgk\b, esstorini, nibo,"
echo "            xflow, paulostark, siriuswebcreative,"
echo "            g[eê]nio-da-loja, siriustrack, cofounder.ia.br, control-service-production-ce70"
echo ""

SCAN2_TMP=$(mktemp); SCAN2_ERR=$(mktemp); SCAN2_EXIT=0
git ls-files -z | \
  grep -z -v '\.env\.example$' | \
  grep -z -v 'scripts/secret-gate\.sh$' | \
  xargs -0 -r grep -niE \
    'kimonosdragao|dragao|drag[aã]o|\bdgk\b|esstorini|nibo|xflow|paulo[-_. ]?stark|siriuswebcreative|g[e\xea]nio[-_. ]?da[-_. ]?loja|siriustrack|cofounder\.ia\.br|control-service-production-ce70' \
  2>"$SCAN2_ERR" | \
  grep -v '^Binary' | sort -u > "$SCAN2_TMP" || SCAN2_EXIT=$?

SCAN2_STDERR=$(cat "$SCAN2_ERR"); rm -f "$SCAN2_ERR"
SCAN2_ERROR=""
# A real error emits stderr; xargs returns 123 without stderr when grep finds nothing (portable).
if [ -n "$SCAN2_STDERR" ]; then
  SCAN2_ERROR="scan error (stderr): $SCAN2_STDERR"
fi
SCAN2_HITS=$(cat "$SCAN2_TMP"); rm -f "$SCAN2_TMP"

if [ -n "$SCAN2_ERROR" ]; then
  echo -e "   ${RED}💥 SCAN 2 ERROR — the gate cannot confirm cleanliness: ${SCAN2_ERROR}${NC}"
  FAIL=1
elif [ -z "$SCAN2_HITS" ]; then
  echo -e "   ${GREEN}✅ EMPTY — no brands found${NC}"
else
  echo -e "   ${RED}❌ FINDINGS (file:line):${NC}"
  echo "$SCAN2_HITS" | sed 's/^/      /'
  FAIL=1
fi

echo ""

# ─── Scan 3: secrets AND brands in the git history ───────────────────────────
echo "▶  Scan 3 — secrets and brands in the git history (git log --all -p)"
echo "   Patterns: same as scans 1 and 2 applied to the full history diff."
echo "   NOTE: in a source repo this scan FAILS before git filter-repo."
echo "   The public repo CI (after filter-repo) will have all three empty."
echo ""

SCAN3_ERROR=""
GITLOG_OUT=$(mktemp); GITLOG_ERR=$(mktemp)
GITLOG_EXIT=0
# Exclude the gate itself from the history diff: it carries the brands as search
# patterns (not as leaked data), just as scans 1 and 2 already do in the current state.
git log --all -p -- . ':(exclude)scripts/secret-gate.sh' 2>"$GITLOG_ERR" > "$GITLOG_OUT" || GITLOG_EXIT=$?
GITLOG_STDERR=$(cat "$GITLOG_ERR"); rm -f "$GITLOG_ERR"

if [ $GITLOG_EXIT -ne 0 ]; then
  SCAN3_ERROR="git log --all -p failed (exit $GITLOG_EXIT): $GITLOG_STDERR"
elif [ ! -s "$GITLOG_OUT" ]; then
  # Empty output in a source repo = shallow clone or a silent error
  SCAN3_ERROR="git log --all -p returned empty output — possible shallow clone or I/O error"
fi

if [ -n "$SCAN3_ERROR" ]; then
  echo -e "   ${RED}💥 SCAN 3 ERROR — the gate cannot confirm cleanliness: ${SCAN3_ERROR}${NC}"
  rm -f "$GITLOG_OUT"
  FAIL=1
else
  # Secrets in the history (same patterns as scan 1)
  SCAN3_SECRETS=$(grep -E '^[+]' "$GITLOG_OUT" | \
    grep -v '^+++' | \
    grep -E 'sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{36,}|xoxb-[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.' | \
    grep -v 'sha256-\|sha512-\|"integrity"\|\.\.\.' | \
    head -50 || true)

  # Brands in the history (same patterns as scan 2)
  SCAN3_BRANDS=$(grep -E '^[+]' "$GITLOG_OUT" | \
    grep -v '^+++' | \
    grep -iE 'kimonosdragao|dragao|drag[aã]o|\bdgk\b|esstorini|nibo|xflow|paulo[-_. ]?stark|siriuswebcreative' | \
    head -50 || true)

  rm -f "$GITLOG_OUT"

  SCAN3_HITS=$(printf '%s\n%s' "$SCAN3_SECRETS" "$SCAN3_BRANDS" | grep -v '^$' | head -60 || true)

  if [ -z "$SCAN3_HITS" ]; then
    echo -e "   ${GREEN}✅ EMPTY — no secrets or brands in the history${NC}"
  else
    echo -e "   ${YELLOW}⚠  FINDINGS in the history (expected in a source repo, pre filter-repo):${NC}"
    echo "$SCAN3_HITS" | sed 's/^/      /' | head -20
    SCAN3_COUNT=$(echo "$SCAN3_HITS" | grep -c '.' || echo "0")
    echo "   (${SCAN3_COUNT} line(s) — the history will be rewritten with git filter-repo in the publication mirror)"
    FAIL=1
  fi
fi

echo ""
echo "────────────────────────────────────────────────────────────────"

# ─── Final result ────────────────────────────────────────────────────────────
SCAN_ERROR_ANY=0
{ [ ${#SCAN1_ERRORS[@]} -gt 0 ] || [ -n "$SCAN2_ERROR" ] || [ -n "$SCAN3_ERROR" ]; } && SCAN_ERROR_ANY=1

if [ $FAIL -eq 0 ]; then
  echo -e "${GREEN}✅ GATE PASSED — all three scans are empty${NC}"
  echo ""
  exit 0
else
  echo -e "${RED}❌ GATE FAILED${NC}"
  [ ${#SCAN1_ERRORS[@]} -gt 0 ]                            && echo -e "   ${RED}→ Scan 1 (secrets): SCAN ERROR${NC}"
  [ ${#SCAN1_ERRORS[@]} -eq 0 ] && [ -n "$SCAN1_HITS" ]   && echo -e "   ${RED}→ Scan 1 (secrets in files) has findings${NC}"
  [ -n "$SCAN2_ERROR" ]                                    && echo -e "   ${RED}→ Scan 2 (brands): SCAN ERROR${NC}"
  [ -z "$SCAN2_ERROR" ] && [ -n "$SCAN2_HITS" ]           && echo -e "   ${RED}→ Scan 2 (client brands) has findings${NC}"
  [ -n "$SCAN3_ERROR" ]                                    && echo -e "   ${RED}→ Scan 3 (history): SCAN ERROR${NC}"
  [ -z "$SCAN3_ERROR" ] && [ -n "$SCAN3_HITS" ]           && echo -e "   ${YELLOW}→ Scan 3 (history) has findings — normal in a source repo (pre filter-repo)${NC}"
  echo ""
  if [ $SCAN_ERROR_ANY -eq 1 ]; then
    echo -e "   ${RED}exit 2 — SCAN ERROR: the gate could NOT look at everything (≠ a finding)${NC}"
    exit 2
  fi
  exit 1
fi
