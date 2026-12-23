#!/bin/sh
# Builds app.js and zips the store package to dist/koi-pond-new-tab-<version>.zip (any manifest `key` is stripped).
set -e
cd "$(dirname "$0")/.."
npm run build
out="$PWD/dist/koi-pond-new-tab-$(node -p "require('./manifest.json').version").zip"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p dist
rm -f "$out"
node -e "const m=require('./manifest.json');delete m.key;require('fs').writeFileSync(process.argv[1]+'/manifest.json',JSON.stringify(m,null,2)+'\n')" "$stage"
cp -R index.html app.js css fonts icons LICENSE THIRD_PARTY_NOTICES.md PRIVACY.md "$stage"
(cd "$stage" && zip -qr -X "$out" . -x '.DS_Store' '*/.DS_Store')
if unzip -p "$out" manifest.json | grep -q '"key"'; then echo "FATAL: manifest key leaked into $out" >&2; exit 1; fi
echo "$out"
