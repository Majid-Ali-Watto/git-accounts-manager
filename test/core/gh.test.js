'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ghAccounts, ghTokenVariables } = require('../../src/core/gh');

test('ghAccounts reads gh auth status', () => {
  const status = `github.com
  ✓ Logged in to github.com account office-me (keyring)
  - Active account: true
  - Token: gho_************************************
  - Token scopes: 'gist', 'read:org', 'repo'

  X Failed to log in to github.com account Me (keyring)
  - Active account: false
ghe.example.com
  ✓ Logged in to ghe.example.com account other (keyring)
  - Active account: true
`;
  assert.deepEqual(ghAccounts(status), [
    { host: 'github.com', login: 'office-me', active: true, ok: true, scopes: ['gist', 'read:org', 'repo'] },
    { host: 'github.com', login: 'Me', active: false, ok: false, scopes: [] },
    { host: 'ghe.example.com', login: 'other', active: true, ok: true, scopes: [] },
  ]);
});

test('ghAccounts keeps an account GitHub did not answer for', () => {
  assert.deepEqual(ghAccounts('github.com\n  X Timeout trying to log in to github.com account Me (keyring)\n  - Active account: true\n'),
    [{ host: 'github.com', login: 'Me', active: true, ok: true, scopes: [], timedOut: true }]);
});

test('ghTokenVariables: Enterprise servers have their own', () => {
  assert.equal(ghTokenVariables('github.com')[0], 'GH_TOKEN');
  assert.equal(ghTokenVariables('acme.ghe.com')[0], 'GH_TOKEN');
  assert.equal(ghTokenVariables('ghe.example.com')[0], 'GH_ENTERPRISE_TOKEN');
});
