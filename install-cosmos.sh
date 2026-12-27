#!/usr/bin/env bash
# Cosmos installer (macOS, Linux, Git Bash): the Cosmos skill plus its tools.
#   ./install-cosmos.sh              everything
#   ./install-cosmos.sh video code   only those floors or tools
#   ./install-cosmos.sh --dry-run    print the plan, change nothing
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
PY=""   # run it: on Windows python3 may be a Microsoft Store stub that only prints a message
for c in python3 python; do if "$c" -c 'import sys; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1; then PY="$c"; break; fi; done
[ -n "$PY" ] || { echo "Python 3.9+ is required" >&2; exit 1; }
for tool in git claude node uv; do command -v "$tool" >/dev/null || echo "warning: '$tool' not found; tools that need it will fail" >&2; done

names=(); dry=()
for a in "$@"; do if [ "$a" = --dry-run ]; then dry=(--dry-run); else names+=("$a"); fi; done
[ ${#names[@]} -gt 0 ] || names=(all)
if [ ${#dry[@]} -eq 0 ]; then
  DST="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/cosmos"
  mkdir -p "$DST" && cp -R "$SRC/skills/cosmos/." "$DST/"
  echo "Cosmos skill: $DST"
fi
exec "$PY" "$SRC/skills/cosmos/scripts/cosmos.py" install "${names[@]}" ${dry[@]+"${dry[@]}"}
