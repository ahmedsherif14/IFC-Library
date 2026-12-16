#!/usr/bin/env bash
# Fill lib/ (not in the repo) from npm so the app runs locally for the tests. Usage: tests/setup-lib.sh
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
( cd "$tmp" && npm pack three web-ifc fflate --silent >/dev/null && for f in *.tgz; do mkdir -p "${f%.tgz}"; tar xzf "$f" -C "${f%.tgz}"; done )
mkdir -p lib
t=$(ls -d "$tmp"/three-*/); w=$(ls -d "$tmp"/web-ifc-*/); z=$(ls -d "$tmp"/fflate-*/)
cp "$t/package/build/three.module.js" lib/three.module.min.js
cp "$t/package/build/three.core.js" lib/
cp "$t/package/examples/jsm/controls/OrbitControls.js" lib/
cp "$w/package/web-ifc-api.js" "$w/package/web-ifc.wasm" lib/
cp "$z/package/umd/index.js" lib/fflate.js
echo "lib/ ready"
