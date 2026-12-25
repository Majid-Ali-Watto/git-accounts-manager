'use strict';
// Signing keys, commit rewriting, the guard's hook lines, account suggestions, and export files.

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../../src/core');

test('isSigningKey takes .pub files and GPG ids, and nothing git could read as an option', () => {
  for (const key of ['~/.ssh/me.pub', 'C:\\Users\\me\\k.pub', 'ABCDEF0123456789', '0xABCDEF01']) assert.equal(core.isSigningKey(key), true, key);
  for (const key of ['', '-x.pub', 'a\nb.pub', '~/.ssh/id_rsa', 'me@x.example', undefined]) assert.equal(core.isSigningKey(key), false, String(key));
});

test('judgeSigning: turns signing with another account\'s key off when the account has none', () => {
  const identities = { 'github.com/work': { signingKey: '~/.ssh/work.pub' } };
  const me = { host: 'github.com', login: 'me' };
  const signing = { key: '~/.ssh/work.pub', format: 'ssh', sign: true };
  assert.deepEqual(core.judgeSigning(signing, me, null, identities).config, [['commit.gpgsign', 'false']]);
  assert.equal(core.judgeSigning({ ...signing, key: '~/.ssh/own.pub' }, me, null, identities), null); // not ours to judge
  assert.equal(core.judgeSigning(signing, { ...me, login: 'work' }, identities['github.com/work'], identities), null);
  assert.equal(core.judgeSigning({ ...signing, sign: false }, me, null, identities), null);
});

test('a signing key never comes from a repo\'s file', () => {
  const project = core.parseProject('{"account":"me","signingKey":"~/.ssh/x.pub"}');
  assert.equal(project.signingKey, undefined);
});

test('parseGpgKeys', () => {
  const out = 'sec:u:255:22:0123456789ABCDEF:1:::u:::scESC:::+:::23::0:\nfpr:::::::::AAAA0123456789ABCDEF:\nuid:u::::1::X::Mona \\x3a <m@x.example>::::::::::0:\nssb:u:::B:\nfpr:::::::::BBBB:\n';
  assert.deepEqual(core.parseGpgKeys(out), [{ id: 'AAAA0123456789ABCDEF', user: 'Mona : <m@x.example>' }]);
});

test('rewriteCommit changes the people and parents, drops signatures, and keeps every other byte', () => {
  const raw = 'tree t\nparent p1\nparent p2\nauthor Old N <old@x> 1 +0200\ncommitter GitHub <noreply@x> 2 -0330\n'
    + 'gpgsig -----BEGIN\n line\n \n -----END\nencoding latin1\n\nauthor in the message \xe9\n\ngpgsig x\n';
  const next = core.rewriteCommit(raw, new Map([['p1', 'n1']]), { name: 'Zoë', email: 'z@x' });
  assert.equal(next, 'tree t\nparent n1\nparent p2\nauthor Zo\xc3\xab <z@x> 1 +0200\ncommitter Zo\xc3\xab <z@x> 2 -0330\n'
    + 'encoding latin1\n\nauthor in the message \xe9\n\ngpgsig x\n');
  assert.match(core.rewriteCommit(raw, new Map(), null), /author Old N <old@x> 1/);
});

test('the guard\'s line goes after the first one and comes out again', () => {
  const husky = '#!/usr/bin/env sh\nnpm test\n';
  const added = core.addHookLine(husky, 'pre-commit');
  assert.deepEqual(added.split('\n').map(l => l.slice(0, 9)), ['#!/usr/bi', 'g="$(git ', 'npm test', '']);
  assert.equal(core.addHookLine(added, 'pre-commit'), added);
  assert.equal(core.removeHookLine(added), husky);
  assert.equal(core.removeHookLine(core.addHookLine(null, 'pre-push')), null);
  assert.equal(core.addHookLine('#!/usr/bin/env python3\n', 'pre-push'), null);
});

test('suggestAccount: what was chosen for the owner before, or the owner itself', () => {
  const server = core.serverFor('github.com');
  const known = [{ host: 'github.com', login: 'Me' }, { host: 'github.com', login: 'work' }, { host: 'gitlab.com', login: 'acme' }];
  const owners = { 'github.com/acme': 'github.com/work', 'github.com/gone': 'github.com/removed' };
  const login = slug => core.suggestAccount({ server, slug }, known, owners)?.account.login;
  assert.deepEqual(['Acme/x', 'me/x', 'other/x', 'gone/x'].map(login), ['work', 'Me', undefined, undefined]);
});

test('parseImport keeps what is valid and drops the rest', () => {
  const data = {
    accounts: [{ host: 'GitHub.com', login: 'me', token: 'x' }, { host: 'github.com', login: '../x' }],
    identities: { 'github.com/me': { name: 'Me', email: 'a@b.c', signingKey: '-x', other: 1 }, me: { name: 'Me', email: 'a@b.c', other: 1 }, 'x y/z': { email: 'a@b.c' }, 'github.com/n': { name: 'a\nb' } },
    selfHostedServers: { 'git.example.com': 'gitlab', 'bad host': 'gitlab', 'x.example.com': 'nope' },
    folderAccounts: { '~/work': 'gitlab.com/me', '/srv': { account: 'me' }, relative: 'me', '/bad': { account: '-x' }, '/n': 5 },
    ownerAccounts: { 'github.com/acme': 'github.com/me', bad: 'x', 'github.com/y': 3 },
  };
  assert.deepEqual(core.parseImport(core.exportText(data)), {
    accounts: [{ host: 'github.com', login: 'me' }],
    identities: { me: { name: 'Me', email: 'a@b.c' } },
    selfHostedServers: { 'git.example.com': 'gitlab' },
    folderAccounts: { '~/work': 'gitlab.com/me', '/srv': { account: 'me' } },
    ownerAccounts: { 'github.com/acme': 'github.com/me' },
  });
  for (const text of ['', 'null', '{}', '{"app":"git-accounts-manager","version":2}']) assert.throws(() => core.parseImport(text), /exported by/);
  assert.deepEqual(core.newEntries({ me: 1 }, { 'github.com/ME': 2, you: 3 }, core.sameAccountKey), { you: 3 });
});
