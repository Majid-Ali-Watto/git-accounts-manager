'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseConfig, configAll, configValue, httpsCredential } = require('../../src/core/config');

test('parseConfig reads git config --list -z', () => {
  const config = parseConfig('user.email\na@b.c\0alias.x\n!f() {\n}\0core.bare\0user.email\nd@e.f\0');
  assert.deepEqual(configAll(config, 'user.email'), ['a@b.c', 'd@e.f']);
  assert.equal(configValue(config, 'user.email'), 'd@e.f');
  assert.equal(configValue(config, 'alias.x'), '!f() {\n}');
  assert.equal(configValue(config, 'core.bare'), 'true');
});

test('httpsCredential follows git\'s helper order, URL sections and resets', () => {
  const url = 'https://github.com/o/r.git';
  const gh = '!"C:/Program Files/GitHub CLI/gh.exe" auth git-credential';
  assert.deepEqual(httpsCredential([['credential.helper', 'osxkeychain']], url), { helpers: ['osxkeychain'], gh: false, username: null });
  assert.deepEqual(httpsCredential([['credential.helper', 'store'], ['credential.https://github.com.helper', ''], ['credential.https://github.com.helper', gh]], url),
    { helpers: ['gh'], gh: true, username: null });
  assert.deepEqual(httpsCredential([['credential.helper', '/usr/lib/git-credential-manager'], ['credential.https://github.com.helper', gh]], url),
    { helpers: ['manager', 'gh'], gh: false, username: null });
  assert.deepEqual(httpsCredential([['credential.https://gitlab.com.helper', gh], ['credential.https://github.com/o.username', 'me'], ['credential.https://github.com/other.username', 'no']], url),
    { helpers: [], gh: false, username: 'me' });
});
