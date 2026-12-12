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
  - Token scopes: 'gist', 'read:org', 'repo'

  X Failed to log in to github.com account Me (keyring)
  - Active account: false
ghe.example.com
  ✓ Logged in to ghe.example.com account other (keyring)
  - Active account: true
`;
  assert.deepEqual(p.ghAccounts(status), [
    { login: 'office-me', active: true, ok: true, scopes: ['gist', 'read:org', 'repo'] },
    { login: 'Me', active: false, ok: false, scopes: [] },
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

test('parseProject reads the project file and says what is wrong with it', () => {
  assert.deepEqual(p.parseProject(p.projectText('Me')), { account: 'Me' });
  assert.deepEqual(p.parseProject('{"account": "office-me", "name": " Me ", "email": "me@office.example"}'),
    { account: 'office-me', name: 'Me', email: 'me@office.example' });
  assert.throws(() => p.parseProject('account: Me'), /isn't JSON/);
  assert.throws(() => p.parseProject('{"account": "bad login!"}'), /needs "account"/);
  assert.throws(() => p.parseProject('[]'), /needs "account"/);
  assert.throws(() => p.parseProject('{"account": "Me", "email": "nope"}'), /isn't an email/);
});

test('judge: the project file decides the account, and its identity wins', () => {
  const project = { account: 'office-me', email: 'me@office.example' };
  const r = p.judge({ remote: 'git@github-personal:Org/x.git', email: 'me@home.example', name: 'Me' },
    { active: 'Me' }, logins, identities, project);
  assert.equal(r.login, 'Me');
  assert.equal(r.want, 'office-me');
  assert.deepEqual(r.problems, [
    'This project uses office-me, origin pushes as Me',
    'gh is signed in as Me, this project uses office-me',
    'Commits use me@home.example, office-me uses me@office.example',
  ]);
  const ok = p.judge({ remote: 'git@github-work:Org/x.git', email: 'me@office.example', name: 'Me' },
    { active: 'office-me' }, logins, identities, project);
  assert.deepEqual(ok.problems, []);
});

test('judge: a broken project file, and one in a repo without a GitHub remote', () => {
  const broken = p.judge({ remote: 'git@github-personal:Me/x.git', email: 'me@home.example' }, { active: 'Me' }, logins,
    identities, { error: '.github-account isn\'t JSON' });
  assert.deepEqual(broken.problems, ['.github-account isn\'t JSON']);
  const none = p.judge({ remote: '', email: '' }, { active: 'Me' }, logins, identities, { account: 'Me' });
  assert.deepEqual(none.problems, ['This project uses Me, but it has no GitHub remote named origin']);
});

test('identityFor merges the project file over the saved identity', () => {
  assert.deepEqual(p.identityFor(identities, 'ME', { account: 'Me', email: 'x@y.z' }), { name: 'Me', email: 'x@y.z' });
  assert.deepEqual(p.identityFor(identities, 'Me', { account: 'office-me', email: 'x@y.z' }), identities.me);
  assert.equal(p.identityFor(identities, 'nobody', null), null);
});

test('hostBlock goes before the first Host, after the global lines', () => {
  const block = p.hostBlock(p.hostAlias('Me'), `~/.ssh/${p.keyName('Me')}`, 'Me');
  assert.match(block, /^Host github-me$/m);
  assert.match(block, /IdentityFile ~\/\.ssh\/github_me/);
  const config = 'Include extra\nServerAliveInterval 30\n\nHost *\n  IdentityFile ~/.ssh/id_rsa\n';
  const out = p.insertHostBlock(config, block);
  assert.ok(out.startsWith(`Include extra\nServerAliveInterval 30\n\n${block}\n\nHost *`));
  assert.deepEqual(p.sshHosts(out), [{ alias: 'github-me', hostName: 'ssh.github.com' }]);
  assert.equal(p.insertHostBlock('', block), `${block}\n`);
  assert.equal(p.insertHostBlock('Compression yes', block), `Compression yes\n\n${block}\n`);
});

test('noreplyEmail', () => {
  assert.equal(p.noreplyEmail(123, 'Me'), '123+Me@users.noreply.github.com');
});
