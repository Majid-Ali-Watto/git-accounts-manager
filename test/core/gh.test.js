'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ghAccounts } = require('../../src/core/gh');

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
    { login: 'office-me', active: true, ok: true, scopes: ['gist', 'read:org', 'repo'] },
    { login: 'Me', active: false, ok: false, scopes: [] },
  ]);
});
