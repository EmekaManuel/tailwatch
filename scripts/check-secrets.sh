#!/bin/sh
# Fails if anything key-like is tracked, staged or present in git history.
# Reports file names only, never the matched text.
set -u
cd "$(dirname "$0")/.." || exit 2

KEY_RE='CG-[A-Za-z0-9]{20,}'
SECRET_ARRAY_RE='\[([[:space:]]*[0-9]{1,3}[[:space:]]*,){63}[[:space:]]*[0-9]{1,3}[[:space:]]*\]'
fail=0

report() {
  echo "check-secrets: FAIL: $1" >&2
  fail=1
}

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "check-secrets: not a git repository, nothing is tracked yet" >&2
  exit 2
fi

# 1. Files that must never be tracked.
bad_files=$(git ls-files | grep -E '(^|/)\.env($|\.)|keypair[^/]*\.json$|^data/' | grep -v '\.env\.example$' || true)
[ -n "$bad_files" ] && report "sensitive files are tracked: $bad_files"

# 2. Key-like strings in tracked files (working tree and index).
hits=$( { git grep -I -l -E "$KEY_RE" -- . ; git grep --cached -I -l -E "$KEY_RE" -- . ; } 2>/dev/null | sort -u )
[ -n "$hits" ] && report "key-like string in: $hits"

hits=$( git grep --cached -I -l -E "$SECRET_ARRAY_RE" -- . 2>/dev/null )
[ -n "$hits" ] && report "Solana secret-key-like byte array in: $hits"

# 3. History.
if git rev-parse --verify HEAD >/dev/null 2>&1; then
  if git log -p --all | grep -q -E "$KEY_RE"; then
    report "key-like string found in git history (git log -p)"
  fi
fi

# 4. The actual values from a local .env, whatever their shape.
if [ -f .env ]; then
  patterns=$(mktemp)
  trap 'rm -f "$patterns"' EXIT INT TERM
  chmod 600 "$patterns"
  sed -n -E 's/^[[:space:]]*(export[[:space:]]+)?(CG_API_KEY|COINGECKO_API_KEY|SOLANA_SECRET_KEY)[[:space:]]*=[[:space:]]*["'\'']?([^"'\''#[:space:]]+).*/\3/p' .env \
    | awk 'length($0) >= 8' > "$patterns"
  if [ -s "$patterns" ]; then
    hits=$( { git grep -I -l -F -f "$patterns" -- . ; git grep --cached -I -l -F -f "$patterns" -- . ; } 2>/dev/null | sort -u )
    [ -n "$hits" ] && report "a secret from .env appears in: $hits"
    if git rev-parse --verify HEAD >/dev/null 2>&1 && git log -p --all | grep -q -F -f "$patterns"; then
      report "a secret from .env appears in git history"
    fi
    if [ -d data ] && grep -r -I -l -F -f "$patterns" data >/dev/null 2>&1; then
      report "a secret from .env appears under data/"
    fi
  fi
fi

[ "$fail" -eq 0 ] && echo "check-secrets: OK"
exit "$fail"
