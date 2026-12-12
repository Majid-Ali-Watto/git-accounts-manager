'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { identityOf, identityFor, noreplyEmail } = require('../../src/core/identity');
const { identities } = require('./fixtures');

test('identityOf reads "host/login" keys, and older keys as github.com logins', () => {
  assert.deepEqual(identityOf(identities, { host: 'github.com', login: 'ME' }), identities.me);
  assert.deepEqual(identityOf(identities, { host: 'gitlab.com', login: 'me' }), identities['gitlab.com/me']);
  assert.equal(identityOf(identities, { host: 'bitbucket.org', login: 'me' }), null);
});

test('identityFor merges the project over the saved identity when it names the same account', () => {
  const me = { host: 'github.com', login: 'Me' };
  assert.deepEqual(identityFor(identities, me, { account: 'me', email: 'x@y.z' }), { name: 'Me', email: 'x@y.z' });
  assert.deepEqual(identityFor(identities, me, { account: 'me', host: 'gitlab.com', email: 'x@y.z' }), identities.me);
  assert.deepEqual(identityFor(identities, me, { account: 'office-me', email: 'x@y.z' }), identities.me);
  assert.equal(identityFor(identities, { host: 'github.com', login: 'nobody' }, null), null);
  assert.equal(identityFor(identities, null, null), null);
});

test('noreplyEmail', () => {
  assert.equal(noreplyEmail(123, 'Me'), '123+Me@users.noreply.github.com');
});
