#!/bin/sh
# Build <name>-<version>.vsix with zip: a .vsix is a zip of the extension plus two manifests (scripts/vsix-manifest.js).
set -eu
cd "$(dirname "$0")/.."
build=$(mktemp -d)
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/extension"
cp -r package.json package.nls*.json l10n src media CHANGELOG.md "$build/extension/"
cp LICENSE "$build/extension/LICENSE.txt"
out=$(node scripts/vsix-manifest.js "$build")
rm -f "$out"
# -X: no extra fields (Unix times, uid/gid), which Open VSX rejects. -D: no directory entries, like vsce.
# Written to a file, not stdout, so entries carry their sizes up front instead of data descriptors.
(cd "$build" && zip -qrXD "$OLDPWD/$out" '[Content_Types].xml' extension.vsixmanifest extension)
echo "$out"
