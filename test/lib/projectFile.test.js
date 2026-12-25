'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readProjectFile, writeProjectFile } = require('../../src/lib/projectFile');

test('writeProjectFile replaces the file, but never writes through a symbolic link', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gag-project-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, '.git-account');
  assert.equal(readProjectFile(root), null);
  writeProjectFile(root, 'a longer text');
  writeProjectFile(root, 'short');
  assert.equal(readProjectFile(root), 'short');

  for (const target of ['victim', 'missing']) {
    fs.rmSync(file);
    if (target === 'victim') fs.writeFileSync(path.join(root, target), 'precious');
    try {
      fs.symlinkSync(path.join(root, target), file);
    } catch (error) {
      if (error.code === 'EPERM') return t.skip('Windows needs developer mode or an administrator for links');
      throw error;
    }
    assert.throws(() => writeProjectFile(root, 'x'), /symbolic link/);
  }
  assert.equal(fs.readFileSync(path.join(root, 'victim'), 'utf8'), 'precious');
  assert.equal(fs.existsSync(path.join(root, 'missing')), false);
});
