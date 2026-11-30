#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
./script/nsh check app
./script/nsh test app "$@"
