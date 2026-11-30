#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
./build.sh
app="$PWD/RepoRadar.app"
# Restart only an instance running this checkout's executable.
pkill -f -x "$app/Contents/MacOS/RepoRadar" || true
open -n "$app"
