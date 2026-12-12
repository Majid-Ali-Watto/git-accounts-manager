'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { same, isLogin, isEmail, isHost, hasControl } = require('../../src/core/common');

test('same compares case-insensitively and is false when either side is missing', () => {
  assert.equal(same('Me', 'ME'), true);
  assert.equal(same('Me', 'you'), false);
  assert.equal(same('', ''), false);
  assert.equal(same(null, 'Me'), false);
});

test('isLogin accepts logins from every host, and nothing that could escape a path or a config line', () => {
  for (const ok of ['octocat', 'Majid-Ali', 'a', 'a1-b2', 'first.last', 'under_score']) assert.equal(isLogin(ok), true, ok);
  for (const bad of ['', '-lead', '.hidden', '../etc', 'a..b', 'a/b', 'a b', 'a\nHost *', 'x'.repeat(65), undefined, 42]) {
    assert.equal(isLogin(bad), false, String(bad));
  }
});

test('isEmail, isHost and hasControl', () => {
  assert.equal(isEmail('me@example.com'), true);
  for (const bad of ['', 'nope', 'a b@c.d', 'a@b@c', undefined]) assert.equal(isEmail(bad), false, String(bad));
  assert.equal(isHost('git.example.com'), true);
  for (const bad of ['localhost', 'a b.com', '-x.com', 'x.com/path', '']) assert.equal(isHost(bad), false, bad);
  assert.equal(hasControl('a\nb'), true);
  assert.equal(hasControl('Mona Lisa'), false);
});
