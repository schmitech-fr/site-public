#!/usr/bin/env bash
# Static, read-only demo of the KubeTower console, for schmitech.fr/kubetower/.
# Usage: build.sh <kubetower-clone> <tag> <out-dir>
# Builds a throwaway archive of the tag: the clone is not modified.
set -euo pipefail
HERE=$(dirname "$(readlink -f "$0")")
REPO=$1 TAG=$2 OUT=$(readlink -f "$3")
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
git -C "$REPO" archive "$TAG" web CHANGELOG.md LICENSE internal/web/static/pwa/icon.svg | tar -x -C "$WORK"
mkdir -p "$WORK/web/demo"
cp "$HERE"/{index.html,main.tsx,shim.ts,answers.ts,data.ts,demo.css,vite.demo.config.ts} "$WORK/web/demo/"
printf 'declare const __KT_SOURCE__: string;\n' > "$WORK/web/demo/env.d.ts"
cd "$WORK/web"
# The fixtures are invented, but some look like a real network: documentation addresses
# and generic node names before they reach the bundle.
python3 -I "$HERE/../demo-guard.py" scrub measure
sed -i -E 's/kubeworker([0-9]+)/worker-\1/g; s/kubemaster([0-9]*)/control-plane\1/g' measure/*.ts
npx -y pnpm@12.25.1 install --frozen-lockfile >/dev/null
KT_SOURCE="https://github.com/thonicdev/kubetower/tree/$TAG" KT_DEMO_OUT="$OUT" npx vite build --config demo/vite.demo.config.ts --logLevel warn
cp "$WORK/LICENSE" "$OUT/LICENSE.txt"
cp "$WORK/internal/web/static/pwa/icon.svg" "$OUT/icon.svg"
python3 -I "$HERE/../demo-guard.py" check "$OUT"
du -sh "$OUT"
