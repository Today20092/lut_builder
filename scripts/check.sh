#!/bin/sh
# One command for every fast check. Use `scripts/check.sh --full` to add tests and the build.
set -e
cd "$(dirname "$0")/.."
mode=$1

python_checks() {
  uv run ruff format --check . && uv run ruff check . && uv run ty check
}
frontend_lint() {
  cd frontend && pnpm format:check && pnpm lint
}
# In --full, `pnpm build` below does the `pnpm typecheck` part; repeating it costs about 20 seconds.
frontend_types() {
  cd frontend && { [ "$mode" = "--full" ] || pnpm typecheck; } && pnpm typecheck:strict-index && pnpm typecheck:ui
}

# Run the three groups at once, then print each group's output whole. Every group
# finishes, so one run reports all failures.
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
python_checks >"$logs/python" 2>&1 & python=$!
frontend_lint >"$logs/lint" 2>&1 & lint=$!
frontend_types >"$logs/types" 2>&1 & types=$!
failed=
wait "$python" || failed="$failed python"
wait "$lint" || failed="$failed frontend-lint"
wait "$types" || failed="$failed frontend-types"
cat "$logs/python" "$logs/lint" "$logs/types"
if [ -n "$failed" ]; then
  echo "Failed:$failed" >&2
  exit 1
fi

if [ "$mode" = "--full" ]; then
  (cd frontend && pnpm build && pnpm test)
  uv run pytest -q
  # Browser LUTs must match Python's.
  node --experimental-strip-types --test frontend/tests/python-parity.mjs frontend/tests/imported-lut-parity.mjs
fi
