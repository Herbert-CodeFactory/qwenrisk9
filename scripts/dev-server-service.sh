#!/bin/sh
set -eu

RUNTIME_DIR=${FOSSRISK_RUNTIME_DIR:-/workspace/FossRisk-runtime}
SERVICE_ROOT="$RUNTIME_DIR/services"
SERVICE_DIR="$RUNTIME_DIR/services/development"
S6_SVC=${S6_SVC:-/command/s6-svc}
S6_SVSCAN=${S6_SVSCAN:-/command/s6-svscan}
S6_SVSTAT=${S6_SVSTAT:-/command/s6-svstat}

ensure_supervisor() {
  [ -x "$S6_SVSCAN" ] || { echo "s6-svscan is unavailable: $S6_SVSCAN" >&2; return 1; }
  if "$S6_SVSTAT" "$SERVICE_DIR" >/dev/null 2>&1; then
    return 0
  fi

  [ -d "$SERVICE_ROOT" ] || { echo "FossRisk service root is missing: $SERVICE_ROOT" >&2; return 1; }
  mkdir -p "$RUNTIME_DIR/logs"
  nohup "$S6_SVSCAN" "$SERVICE_ROOT" </dev/null >>"$RUNTIME_DIR/logs/s6-svscan.log" 2>&1 &

  attempt=0
  while [ "$attempt" -lt 50 ]; do
    if "$S6_SVSTAT" "$SERVICE_DIR" >/dev/null 2>&1; then
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 0.1
  done

  echo "s6 supervisor did not become ready for $SERVICE_DIR" >&2
  return 1
}

command=${1:-status}
case "$command" in
  start)
    [ -x "$S6_SVC" ] || { echo "s6-svc is unavailable: $S6_SVC" >&2; exit 1; }
    ensure_supervisor
    exec "$S6_SVC" -u "$SERVICE_DIR"
    ;;
  restart)
    [ -x "$S6_SVC" ] || { echo "s6-svc is unavailable: $S6_SVC" >&2; exit 1; }
    ensure_supervisor
    exec "$S6_SVC" -r "$SERVICE_DIR"
    ;;
  status)
    [ -x "$S6_SVSTAT" ] || { echo "s6-svstat is unavailable: $S6_SVSTAT" >&2; exit 1; }
    [ -d "$SERVICE_DIR/supervise" ] || { echo "FossRisk development service is not supervised at $SERVICE_DIR" >&2; exit 1; }
    exec "$S6_SVSTAT" "$SERVICE_DIR"
    ;;
  check)
    script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
    exec python3 "$script_dir/check-development-server.py"
    ;;
  *)
    echo "Usage: $0 {start|restart|status|check}" >&2
    exit 2
    ;;
esac
