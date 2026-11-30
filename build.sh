#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
case "${1:-debug}" in debug|release) ;; *) echo "usage: ./build.sh [debug|release]" >&2; exit 2 ;; esac
mkdir -p .build
staging=$(mktemp -d "$PWD/.build/nsh-package.XXXXXXXX")
trap 'rm -rf "$staging"' EXIT
sips -s format png AppIcon.icns --out "$staging/icon.png" >/dev/null
args=(--target macos --out "$staging" --icon "$staging/icon.png" --build "${BUILD:-$(git rev-list --count HEAD)}")
if [[ -n "${VERSION:-}" ]]; then args+=(--app-version "$VERSION"); fi
identity="${SIGN_IDENTITY:-Apple Development: Oscar Passion (8HXY99Y2JK)}"
if [[ "$identity" != "-" ]] && security find-identity -v -p codesigning | grep -F "\"$identity\"" >/dev/null; then
    args+=(--sign "$identity")
fi
./script/nsh package app "${args[@]}"
codesign --verify --deep --strict "$staging/RepoRadar.app"
# Replace the previous build only after NSH has finished packaging and signing.
if [[ -d RepoRadar.app ]]; then mv RepoRadar.app "$staging/previous.app"; fi
if ! mv "$staging/RepoRadar.app" RepoRadar.app; then
    if [[ -d "$staging/previous.app" ]]; then mv "$staging/previous.app" RepoRadar.app; fi
    exit 1
fi
for archive in "$staging"/*.tar.gz; do
    if [[ -f "$archive" ]]; then mkdir -p .build/updates; mv "$archive" .build/updates/; fi
done
echo "Built $PWD/RepoRadar.app"
