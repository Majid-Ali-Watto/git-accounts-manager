'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { judge } = require('../../src/core/judge');
const { endpoints, identities } = require('./fixtures');

const ctx = (gh, extra = {}) => ({ gh, endpoints, identities, ...extra });
const gh = (active, tokenFromEnv = false) => ({ active, tokenFromEnv });

test('judge: everything agrees', () => {
  const r = judge({ remote: 'git@github-personal:Me/x.git', email: 'ME@home.example' }, ctx(gh('Me')));
  assert.deepEqual(r.account, { host: 'github.com', login: 'Me' });
  assert.equal(r.slug, 'Me/x');
  assert.deepEqual(r.problems, []);
});

test('judge: gh and commit email disagree with the remote', () => {
  const r = judge({ remote: 'git@github-personal:Me/x.git', email: 'me@office.example' }, ctx(gh('office-me')));
  assert.deepEqual(r.problems, [
    'gh is signed in as office-me, this repo pushes as Me',
    'Commits use me@office.example, Me uses me@home.example',
  ]);
});

test('judge: https pushes as the gh account; GH_TOKEN overrides switching', () => {
  const r = judge({ remote: 'https://github.com/Org/x', email: '' }, ctx(gh('office-me', true)));
  assert.equal(r.account.login, 'office-me');
  assert.deepEqual(r.problems, ['GH_TOKEN is set in the environment: gh ignores the account switch']);
});

test('judge: a host whose key failed, and hosts that are not git servers', () => {
  const failed = judge({ remote: 'git@github.com:Org/x.git', email: '' }, ctx(gh('Me')));
  assert.equal(failed.account, null);
  assert.match(failed.problems[0], /Couldn't sign in to GitHub through SSH host github.com/);
  const other = judge({ remote: 'git@example.org:Org/x.git', email: '' }, ctx(gh('Me')));
  assert.equal(other.server, null);
  assert.deepEqual(other.problems, []);
});

test('judge: an HTTPS URL that names its user pushes as that user', () => {
  const r = judge({ remote: 'https://Me@github.com/Me/x.git', email: 'me@home.example' }, ctx(gh('office-me')));
  assert.equal(r.account.login, 'Me');
  assert.equal(r.via, 'HTTPS as Me');
  assert.deepEqual(r.problems, ['gh is signed in as office-me, this repo pushes as Me']);
});

test('judge: the project decides the account, and its identity wins', () => {
  const project = { account: 'office-me', email: 'me@office.example' };
  const r = judge({ remote: 'git@github-personal:Org/x.git', email: 'me@home.example', name: 'Me' }, ctx(gh('Me')), project);
  assert.deepEqual(r.want, { host: 'github.com', login: 'office-me' });
  assert.deepEqual(r.problems, [
    'This project uses office-me, origin pushes as Me',
    'gh is signed in as Me, this project uses office-me',
    'Commits use me@home.example, office-me uses me@office.example',
  ]);
  const ok = judge({ remote: 'git@github-work:Org/x.git', email: 'me@office.example', name: 'Me' }, ctx(gh('office-me')), project);
  assert.deepEqual(ok.problems, []);
});

test('judge: a broken project file, and one in a repo without a remote', () => {
  const broken = judge({ remote: 'git@github-personal:Me/x.git', email: 'me@home.example' }, ctx(gh('Me')),
    { error: '.git-account isn\'t JSON' });
  assert.deepEqual(broken.problems, ['.git-account isn\'t JSON']);
  const none = judge({ remote: '', email: '' }, ctx(gh('Me')), { account: 'Me' });
  assert.deepEqual(none.problems, ['This project uses Me, but it has no remote named origin']);
});

test('judge: GitLab over an alias; gh is not consulted outside github.com', () => {
  const r = judge({ remote: 'git@gitlab-me:group/sub/app.git', email: 'me@gitlab.example', name: 'Me' }, ctx(gh('office-me')));
  assert.equal(r.server.kind, 'gitlab');
  assert.deepEqual(r.account, { host: 'gitlab.com', login: 'me' });
  assert.equal(r.slug, 'group/sub/app');
  assert.deepEqual(r.problems, []);
});

test('judge: a project on another server than origin', () => {
  const r = judge({ remote: 'git@github-personal:Me/x.git', email: 'me@gitlab.example', name: 'Me' }, ctx(gh('Me')),
    { account: 'me', host: 'gitlab.com' });
  assert.deepEqual(r.problems, ['This project uses me · GitLab, but origin is on github.com']);
});

test('judge: Azure DevOps over SSH, named and unnamed accounts, and over HTTPS', () => {
  const named = judge({ remote: 'git@azure-work:v3/org/proj/repo', email: '' }, ctx(gh('Me')));
  assert.deepEqual(named.account, { host: 'dev.azure.com', login: 'work' });
  assert.equal(named.slug, 'org/proj/repo');
  const unnamed = judge({ remote: 'git@azure-unnamed:v3/org/proj/repo', email: '' }, ctx(gh('Me')), { account: 'work' });
  assert.match(unnamed.problems[0], /without a name/);
  const https = judge({ remote: 'https://org@dev.azure.com/org/proj/_git/repo', email: '' }, ctx(gh('Me')));
  assert.equal(https.account, null); // the URL's user is the organization, not an account
  assert.equal(https.via, 'HTTPS (credential helper)');
});

test('judge: a self-hosted GitLab named in the settings', () => {
  const r = judge({ remote: 'https://me@git.example.com/team/app.git', email: '' },
    ctx(gh('Me'), { selfHosted: { 'git.example.com': 'gitlab' } }));
  assert.deepEqual(r.account, { host: 'git.example.com', login: 'me' });
});
