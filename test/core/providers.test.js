'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../../src/core/providers');

test('serverFor knows the public servers by web and SSH host names, and self-hosted ones from the setting', () => {
  assert.equal(p.serverFor('ssh.github.com').host, 'github.com');
  assert.equal(p.serverFor('altssh.gitlab.com').kind, 'gitlab');
  assert.equal(p.serverFor('bitbucket.org').name, 'Bitbucket');
  assert.equal(p.serverFor('ssh.dev.azure.com').host, 'dev.azure.com');
  assert.equal(p.serverFor('myorg.visualstudio.com').kind, 'azure');
  assert.equal(p.serverFor('codeberg.org').kind, 'gitea');
  assert.equal(p.serverFor('git.example.com'), null);
  const own = p.serverFor('Git.Example.com', { 'git.example.com': 'gitlab' });
  assert.deepEqual([own.host, own.kind, own.prefix, own.selfHosted], ['git.example.com', 'gitlab', 'git-example-com', true]);
  assert.equal(p.serverFor('git.example.com', { 'git.example.com': 'nonsense' }), null);
});

test('parseGreeting reads each server\'s ssh -T answer', () => {
  const s = host => p.serverFor(host, { 'git.example.com': 'other' });
  assert.deepEqual(p.parseGreeting(s('github.com'), "Hi Me-2! You've successfully authenticated, but GitHub does not provide shell access."),
    { ok: true, login: 'Me-2' });
  assert.deepEqual(p.parseGreeting(s('gitlab.com'), 'Welcome to GitLab, @first.last!'), { ok: true, login: 'first.last' });
  assert.deepEqual(p.parseGreeting(s('bitbucket.org'), 'authenticated via ssh key.\n\nYou can use git to connect to Bitbucket.'),
    { ok: true, login: null });
  assert.deepEqual(p.parseGreeting(s('bitbucket.org'), 'logged in as me_2.\n'), { ok: true, login: 'me_2' });
  assert.deepEqual(p.parseGreeting(s('ssh.dev.azure.com'), 'remote: Shell access is not supported.\nshell request failed on channel 0'),
    { ok: true, login: null });
  assert.deepEqual(p.parseGreeting(s('codeberg.org'), "Hi there, me! You've successfully authenticated with the key named x"),
    { ok: true, login: 'me' });
  assert.deepEqual(p.parseGreeting(s('github.com'), 'git@github.com: Permission denied (publickey).'), { ok: false, login: null });
  assert.deepEqual(p.parseGreeting(s('git.example.com'), 'Welcome!'), { ok: true, login: null });
  assert.deepEqual(p.parseGreeting(s('git.example.com'), 'Permission denied (publickey).'), { ok: false, login: null });
});

test('account keys, labels and comparison', () => {
  assert.equal(p.accountKey({ host: 'GitLab.com', login: 'Me' }), 'gitlab.com/Me');
  assert.deepEqual(p.parseAccountKey('gitlab.com/me'), { host: 'gitlab.com', login: 'me' });
  assert.deepEqual(p.parseAccountKey('octocat'), { host: 'github.com', login: 'octocat' });
  assert.equal(p.sameAccount({ host: 'github.com', login: 'Me' }, { host: 'GITHUB.com', login: 'me' }), true);
  assert.equal(p.sameAccount({ host: 'github.com', login: 'me' }, { host: 'gitlab.com', login: 'me' }), false);
  assert.equal(p.accountLabel({ host: 'github.com', login: 'me' }), 'me');
  assert.equal(p.accountLabel({ host: 'dev.azure.com', login: 'work' }), 'work · Azure DevOps');
  assert.equal(p.accountLabel({ host: 'git.example.com', login: 'me' }, { 'git.example.com': 'gitlab' }), 'me · git.example.com');
});
