#!/usr/bin/env bash
set -euo pipefail

workdir=$(mktemp -d "${TMPDIR:-/tmp}/fossrisk-ci.XXXXXX")
export FOSSRISK_TEST_STATE_DIR="$workdir"
export GAME_STATE_FILE="$workdir/state.json"
export TEST_SERVER_LOG="$workdir/server.log"
export TEST_PORT="$(node -e "const n=require('net').createServer();n.listen(0,'127.0.0.1',()=>{console.log(n.address().port);n.close()})")"
export BASE_URL="http://127.0.0.1:$TEST_PORT"
HOST=127.0.0.1 PORT="$TEST_PORT" node server.js > "$TEST_SERVER_LOG" 2>&1 &
server_pid=$!
cleanup() { kill "$server_pid" 2>/dev/null || true; wait "$server_pid" 2>/dev/null || true; rm -rf "$workdir"; }
trap cleanup EXIT

ready=false
for _ in {1..100}; do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    printf 'Isolated server exited before becoming ready.\n' >&2
    exit 1
  fi
  if grep -Fq "FossRisk HTTP server running at http://localhost:$TEST_PORT" "$workdir/server.log" && curl -fsS "$BASE_URL/api/game" > /dev/null; then
    ready=true
    break
  fi
  sleep 0.1
done
if [ "$ready" != true ]; then
  printf 'Isolated server did not become ready.\n' >&2
  exit 1
fi

if [ "${1:-test}" = coverage ]; then
  npm run test:coverage -- --runInBand
else
  npm test -- --runInBand
fi
