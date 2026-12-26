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
cp "$HERE"/{index.html,main.tsx,shim.ts,answers.ts,world.ts,console.ts,extra-answers.ts,kafka.ts,kafka-answers.ts,extras.ts,world.test.ts,demo.css,vite.demo.config.ts,vitest.demo.config.ts} "$WORK/web/demo/"
printf 'declare const __KT_SOURCE__: string;\ndeclare const __KT_CONSOLE__: string;\n' > "$WORK/web/demo/env.d.ts"
cd "$WORK/web"
# The fixtures are invented, but some look like a real network: documentation addresses
# before they reach the bundle. The check at the end refuses what is left.
python3 -I "$HERE/../demo-guard.py" scrub measure
# A server's own paths and version, not a person's machine.
sed -i -E "s#/home/user/\.local/state/kubetower#/var/lib/kubetower#; s#/home/user/\.kube/config#/etc/kubetower/kubeconfig#; s#kubetower 0\.4\.0 \([^)]*\)#kubetower $TAG#; s#withoutPassword: true#withoutPassword: false#" measure/site.fixture.ts
# The filter's help and the changelog carry example addresses.
sed -i -E 's/\b10\.0\.(0\.0|1\.7)/203.0.113.\1/g; s/203\.0\.113\.0\.0\/16/203.0.113.0\/24/g; s/203\.0\.113\.1\.7/203.0.113.7/g' ui/src/pages/resources/filterText.ts ../CHANGELOG.md
# The badge, in the top bar: what this is, its source and its licenses (AGPL).
python3 -I "$HERE/badge.py" ui/src/shell/Topbar.tsx
npx -y pnpm@12.25.1 install --frozen-lockfile >/dev/null
npx vitest run --root . --config demo/vitest.demo.config.ts demo/
KT_CONSOLE="https://github.com/thonicdev/kubetower/tree/$TAG" KT_SOURCE="https://github.com/schmitech-fr/site-public/tree/main/scripts/kubetower-demo" KT_DEMO_OUT="$OUT" npx vite build --config demo/vite.demo.config.ts --logLevel warn
cp "$WORK/LICENSE" "$OUT/LICENSE.txt"
node "$HERE/notices.mjs" build/third-party-npm.json "$OUT/THIRD_PARTY_NOTICES.txt"
cp "$WORK/internal/web/static/pwa/icon.svg" "$OUT/icon.svg"
python3 -I "$HERE/../demo-guard.py" check "$OUT"
du -sh "$OUT"
