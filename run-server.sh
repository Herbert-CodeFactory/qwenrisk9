#!/bin/sh
set -eu
cd "$(dirname "$0")"
exec ./scripts/dev-server-service.sh start
