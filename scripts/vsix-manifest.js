'use strict';
// Writes the two .vsix manifests and the Marketplace copy of the README into a build folder (scripts/package.sh).
// The README's relative links and images point at the GitHub repo, since the Marketplace can't resolve them.

const fs = require('fs');
const path = require('path');

const build = process.argv[2];
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const texts = require(path.join(root, 'package.nls.json')); // package.json has %keys% for translated text
const text = s => s.replace(/^%(.+)%$/, (_, key) => texts[key]);
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const repo = pkg.repository.url.replace(/\.git$/, '').replace(/^git\+/, ''); // https://github.com/owner/name
const raw = repo.replace('https://github.com/', 'https://raw.githubusercontent.com/');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8')
  .replace(/(!\[[^\]]*\]\()(?!https?:|#)([^)]+)\)/g, `$1${raw}/HEAD/$2)`) // images
  .replace(/(src=")(?!https?:)([^"]+)"/g, `$1${raw}/HEAD/$2"`)
  .replace(/(href=")(?!https?:|#|mailto:)([^"]+)"/g, `$1${repo}/blob/HEAD/$2"`)
  .replace(/(\]\()(?!https?:|#|mailto:)([^)]+)\)/g, `$1${repo}/blob/HEAD/$2)`); // links
fs.writeFileSync(path.join(build, 'extension', 'README.md'), readme);

const properties = {
  'Microsoft.VisualStudio.Code.Engine': pkg.engines.vscode,
  'Microsoft.VisualStudio.Code.ExtensionDependencies': '',
  'Microsoft.VisualStudio.Code.ExtensionPack': '',
  'Microsoft.VisualStudio.Code.ExtensionKind': 'workspace',
  'Microsoft.VisualStudio.Services.Links.Source': pkg.repository.url,
  'Microsoft.VisualStudio.Services.Links.GitHub': pkg.repository.url,
  'Microsoft.VisualStudio.Services.Links.Support': pkg.bugs.url,
  'Microsoft.VisualStudio.Services.Links.Learn': pkg.homepage,
  'Microsoft.VisualStudio.Services.Branding.Color': pkg.galleryBanner.color,
  'Microsoft.VisualStudio.Services.Branding.Theme': pkg.galleryBanner.theme,
  'Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown': 'true',
  'Microsoft.VisualStudio.Services.Content.Pricing': 'Free',
};
const assets = {
  'Microsoft.VisualStudio.Code.Manifest': 'extension/package.json',
  'Microsoft.VisualStudio.Services.Content.Details': 'extension/README.md',
  'Microsoft.VisualStudio.Services.Content.Changelog': 'extension/CHANGELOG.md',
  'Microsoft.VisualStudio.Services.Content.License': 'extension/LICENSE.txt',
  'Microsoft.VisualStudio.Services.Icons.Default': `extension/${pkg.icon}`,
};
fs.writeFileSync(path.join(build, 'extension.vsixmanifest'), `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${xml(pkg.name)}" Version="${xml(pkg.version)}" Publisher="${xml(pkg.publisher)}" />
    <DisplayName>${xml(pkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${xml(text(pkg.description))}</Description>
    <Tags>${xml(pkg.keywords.join(','))}</Tags>
    <Categories>${xml(pkg.categories.join(','))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
${Object.entries(properties).map(([id, value]) => `      <Property Id="${id}" Value="${xml(value)}" />`).join('\n')}
    </Properties>
    <License>extension/LICENSE.txt</License>
    <Icon>extension/${xml(pkg.icon)}</Icon>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code" /></Installation>
  <Dependencies />
  <Assets>
${Object.entries(assets).map(([type, file]) => `    <Asset Type="${type}" Path="${xml(file)}" Addressable="true" />`).join('\n')}
  </Assets>
</PackageManifest>
`);

const types = { '.json': 'application/json', '.js': 'application/javascript', '.md': 'text/markdown', '.txt': 'text/plain',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.vsixmanifest': 'text/xml' };
fs.writeFileSync(path.join(build, '[Content_Types].xml'), `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
${Object.entries(types).map(([ext, type]) => `  <Default Extension="${ext}" ContentType="${type}" />`).join('\n')}
</Types>
`);
console.log(`${pkg.name}-${pkg.version}.vsix`);
