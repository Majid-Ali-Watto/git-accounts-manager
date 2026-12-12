'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../lib/parse');

test('sshHosts keeps only aliases that reach GitHub', () => {
  const config = `
# work
Host github-work
  HostName ssh.github.com
  Port 443
  IdentityFile ~/.ssh/github_work

Host github-personal gp
  HostName=github.com
Host server
  HostName example.org
Host *
  ServerAliveInterval 30
Host github.com
`;
  assert.deepEqual(p.sshHosts(config), [
    { alias: 'github-work', hostName: 'ssh.github.com' },
    { alias: 'github-personal', hostName: 'github.com' },
    { alias: 'gp', hostName: 'github.com' },
    { alias: 'github.com', hostName: 'github.com' },
  ]);
});

test('parseRemote reads scp, ssh:// and https remotes', () => {
  assert.deepEqual(p.parseRemote('git@github-personal:Me/shadowdev.git\n'),
    { protocol: 'ssh', host: 'github-personal', owner: 'Me', repo: 'shadowdev', user: null });
  assert.deepEqual(p.parseRemote('ssh://git@ssh.github.com:443/Org/app'),
    { protocol: 'ssh', host: 'ssh.github.com', owner: 'Org', repo: 'app', user: null });
  assert.deepEqual(p.parseRemote('https://github.com/Org/app.git'),
    { protocol: 'https', host: 'github.com', owner: 'Org', repo: 'app', user: null });
  assert.equal(p.parseRemote('https://Me@github.com/Me/app.git').user, 'Me');
  assert.equal(p.parseRemote('/srv/git/app.git'), null);
  assert.equal(p.parseRemote('https://github.com/Org'), null);
  assert.equal(p.sshRemote('github-work', 'Org', 'app'), 'git@github-work:Org/app.git');
});

test('ghAccounts reads gh auth status', () => {
  const status = `github.com
  ✓ Logged in to github.com account office-me (keyring)
  - Active account: true
  - Token: gho_************************************

  X Failed to log in to github.com account Me (keyring)
  - Active account: false
ghe.example.com
  ✓ Logged in to ghe.example.com account other (keyring)
  - Active account: true
`;
  assert.deepEqual(p.ghAccounts(status), [
    { login: 'office-me', active: true, ok: true },
    { login: 'Me', active: false, ok: false },
  ]);
});

test('sshLogin reads the greeting', () => {
  assert.equal(p.sshLogin("Hi Me-2! You've successfully authenticated, but GitHub does not provide shell access."), 'Me-2');
  assert.equal(p.sshLogin('git@github.com: Permission denied (publickey).'), null);
});

const logins = { 'github-personal': 'Me', 'github-work': 'office-me', 'github.com': null };
const identities = { me: { name: 'Me', email: 'me@home.example' } };

test('judge: everything agrees', () => {
  const r = p.judge({ remote: 'git@github-personal:Me/x.git', email: 'ME@home.example' }, { active: 'Me' }, logins, identities);
  assert.equal(r.login, 'Me');
  assert.deepEqual(r.problems, []);
});

test('judge: gh and commit email disagree with the remote', () => {
  const r = p.judge({ remote: 'git@github-personal:Me/x.git', email: 'me@office.example' }, { active: 'office-me' }, logins, identities);
  assert.deepEqual(r.problems, [
    'gh is signed in as office-me, this repo pushes as Me',
    'Commits use me@office.example, Me uses me@home.example',
  ]);
});

test('judge: https pushes as the gh account; GH_TOKEN overrides switching', () => {
  const r = p.judge({ remote: 'https://github.com/Org/x', email: '' }, { active: 'office-me', tokenFromEnv: true }, logins, identities);
  assert.equal(r.login, 'office-me');
  assert.deepEqual(r.problems, ['GH_TOKEN is set in the environment: gh ignores the account switch']);
});

test('judge: a GitHub alias whose key failed, and hosts that are not GitHub', () => {
  const failed = p.judge({ remote: 'git@github.com:Org/x.git', email: '' }, { active: 'Me' }, logins, identities);
  assert.equal(failed.login, null);
  assert.match(failed.problems[0], /SSH host github.com/);
  const other = p.judge({ remote: 'git@gitlab.com:Org/x.git', email: '' }, { active: 'Me' }, logins, identities);
  assert.equal(other.login, null);
  assert.deepEqual(other.problems, []);
});

test('judge: an HTTPS URL that names its user pushes as that user', () => {
  const r = p.judge({ remote: 'https://Me@github.com/Me/x.git', email: 'me@home.example' }, { active: 'office-me' }, logins, identities);
  assert.equal(r.login, 'Me');
  assert.equal(r.via, 'HTTPS as Me');
  assert.deepEqual(r.problems, ['gh is signed in as office-me, this repo pushes as Me']);
});
