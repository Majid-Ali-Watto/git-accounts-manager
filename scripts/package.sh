#!/bin/sh
# Build github-accounts-<version>.vsix with zip: a .vsix is a zip of the extension plus two manifests.
set -eu
cd "$(dirname "$0")/.."
eval "$(node -p 'const p = require("./package.json"); `name=${p.name} version=${p.version} publisher=${p.publisher} engine="${p.engines.vscode}"`')"
out="$name-$version.vsix"
build=$(mktemp -d)
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/extension"
cp -r package.json extension.js setup.js lib README.md "$build/extension/"
cat > "$build/extension.vsixmanifest" <<XML
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="$name" Version="$version" Publisher="$publisher" />
    <DisplayName>GitHub Accounts</DisplayName>
    <Description xml:space="preserve">Shows which GitHub account the open repo pushes as and switches it.</Description>
    <Categories>SCM Providers,Other</Categories>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="$engine" /></Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code" /></Installation>
  <Dependencies />
  <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" /></Assets>
</PackageManifest>
XML
cat > "$build/[Content_Types].xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".md" ContentType="text/markdown" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>
XML
rm -f "$out"
(cd "$build" && zip -qr - '[Content_Types].xml' extension.vsixmanifest extension) > "$out"
echo "$out"
