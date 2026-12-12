#!/bin/sh
# Build <name>-<version>.vsix with zip: a .vsix is a zip of the extension plus two manifests (scripts/vsix-manifest.js).
set -eu
cd "$(dirname "$0")/.."
build=$(mktemp -d)
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/extension"
cp -r package.json src media CHANGELOG.md "$build/extension/"
cp LICENSE "$build/extension/LICENSE.txt"
out=$(node scripts/vsix-manifest.js "$build")
rm -f "$out"
(cd "$build" && zip -qr - '[Content_Types].xml' extension.vsixmanifest extension) > "$out"
echo "$out"
