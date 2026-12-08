#!/usr/bin/env bash
# Static web build of My-DevOps in demo mode, for schmitech.fr/my-devops/.
# Usage: build.sh <my-devops-repo> <flutter-bin> <out-dir>
# Builds a throwaway copy of the repository's HEAD: the repository itself is not modified.
# The copy gets a web target and one patch: demo mode is on from the first launch
# (--dart-define=DEMO_ONLY=true), so the page never asks for a real source.
set -euo pipefail
HERE=$(dirname "$(readlink -f "$0")")
REPO=$1 FLUTTER=$2 OUT=$3
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
git -C "$REPO" archive HEAD | tar -x -C "$WORK"
cd "$WORK"
P=lib/core/providers.dart
grep -q 'Future<bool> build() => ref.watch(sourceStoreProvider).demoMode();' "$P" || { echo "demo patch no longer applies to $P" >&2; exit 1; }
sed -i "s|Future<bool> build() => ref.watch(sourceStoreProvider).demoMode();|Future<bool> build() async => const bool.fromEnvironment('DEMO_ONLY') \|\| await ref.watch(sourceStoreProvider).demoMode();|" "$P"
"$FLUTTER" create --platforms=web --project-name my_devops . >/dev/null
"$FLUTTER" pub get >/dev/null
"$FLUTTER" build web --release --no-web-resources-cdn --dart-define=DEMO_ONLY=true --no-wasm-dry-run >/dev/null
# Relative base: the site is served under /site-public/ on GitHub Pages and / on schmitech.fr.
sed -i 's|<base href="/">|<script>document.write('"'"'<base href="'"'"'+location.pathname.replace(/[^/]*$/,"")+'"'"'">'"'"')</script>|' build/web/index.html
grep -q 'location.pathname' build/web/index.html || { echo "base href rewrite failed" >&2; exit 1; }
rm -rf "$OUT"; cp -r build/web "$OUT"
rm -f "$OUT/.last_build_id"
# JS renderer only (no --wasm): drop the skwasm/wimp variants and debug symbols.
rm -rf "$OUT"/canvaskit/{skwasm*,wimp*,webparagraph} "$OUT"/canvaskit/*.symbols "$OUT"/canvaskit/chromium/*.symbols "$OUT"/*.map
python3 -I "$HERE/../demo-guard.py" scrub "$OUT"
python3 -I "$HERE/../demo-guard.py" check "$OUT"
du -sh "$OUT"
