'use strict';
// Every text has a translation in each language, with the same {0} values in it, and none is left over.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const filesIn = dir => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap(e => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const languages = fs.readdirSync(path.join(root, 'l10n')).map(f => /^bundle\.l10n\.(.+)\.json$/.exec(f)[1]);
const unescape = text => text.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c));

const texts = new Set();
for (const file of filesIn(path.join(root, 'src'))) {
  const code = fs.readFileSync(file, 'utf8');
  for (const m of code.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) texts.add(unescape(m[1]));
  test(`${path.relative(root, file)}: t() gets a plain string, which can be looked up`, () => {
    if (!file.endsWith('l10n.js')) assert.deepEqual(code.match(/(?<!l10n\.)\bt\(\s*[^'\s).][^)\n]*/g), null);
  });
}

const values = text => [...new Set(text.match(/\{\d\}/g))].sort();
const links = text => text.match(/\]\(command:[^)]+\)|`[^`]+`/g);

for (const language of languages) {
  test(`${language}: the code's texts`, () => {
    const bundle = read(`l10n/bundle.l10n.${language}.json`);
    assert.deepEqual(Object.keys(bundle).sort(), [...texts].sort());
    for (const [text, translated] of Object.entries(bundle)) assert.deepEqual(values(translated), values(text), translated);
  });
  test(`${language}: package.json's texts`, () => {
    const english = read('package.nls.json');
    const translated = read(`package.nls.${language}.json`);
    assert.deepEqual(Object.keys(translated), Object.keys(english));
    for (const key of Object.keys(english)) assert.deepEqual(links(translated[key]), links(english[key]), key);
  });
}

test('package.json uses every text in package.nls.json, and no others', () => {
  const used = [...fs.readFileSync(path.join(root, 'package.json'), 'utf8').matchAll(/"%([^%"]+)%"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(used)].sort(), Object.keys(read('package.nls.json')).sort());
});
