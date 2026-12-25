'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../../src/core/ssh');
const { serverFor } = require('../../src/core/providers');

test('sshHosts lists concrete aliases with their HostName', () => {
  const config = `
# work
Host github-work
  HostName ssh.github.com
  Port 443

Host github-personal gp
  HostName=github.com
Host server
  HostName example.org
Host *
  ServerAliveInterval 30
Match host x exec "test -f y"
  HostName ignored
Match originalhost gl,gl-* user git
  HostName gitlab.com
Host bare
  IdentityFile ~/.ssh/bare
Match host bare
  HostName codeberg.org
Host github.com
`;
  assert.deepEqual(s.sshHosts(config), [
    { alias: 'github-work', hostName: 'ssh.github.com' },
    { alias: 'github-personal', hostName: 'github.com' },
    { alias: 'gp', hostName: 'github.com' },
    { alias: 'server', hostName: 'example.org' },
    { alias: 'gl', hostName: 'gitlab.com' },
    { alias: 'bare', hostName: 'codeberg.org' },
    { alias: 'github.com', hostName: 'github.com' },
  ]);
});

test('sshIncludes reads every pattern of every Include line', () => {
  assert.deepEqual(s.sshIncludes('Include ~/.ssh/config.d/*\n  include "my file" other # note\nHost x\n'),
    ['~/.ssh/config.d/*', 'my file', 'other']);
});

test('parseSshG and knownHostName', () => {
  const out = 'host gitlab-me\nhostname altssh.gitlab.com\nport 443\nidentityfile ~/.ssh/gitlab_me\nidentityfile ~/.ssh/id_rsa\n';
  assert.deepEqual(s.parseSshG(out), { hostname: 'altssh.gitlab.com', port: '443', identityFiles: ['~/.ssh/gitlab_me', '~/.ssh/id_rsa'] });
  assert.equal(s.knownHostName('github.com', '22'), 'github.com');
  assert.equal(s.knownHostName('ssh.github.com', 443), '[ssh.github.com]:443');
});

test('serverHostBlock uses port 443 where the server offers it, and goes before the first Host', () => {
  const github = serverFor('github.com');
  const block = s.serverHostBlock(github, 'Me', `~/.ssh/${s.keyName(github, 'Me')}`);
  assert.match(block, /^Host github-me$/m);
  assert.match(block, /HostName ssh\.github\.com\n  Port 443/);
  assert.match(block, /IdentityFile ~\/\.ssh\/github_me/);
  const azure = s.serverHostBlock(serverFor('dev.azure.com'), 'work', '~/.ssh/azure_work');
  assert.match(azure, /HostName ssh\.dev\.azure\.com\n  User git/);
  const config = 'Include extra\nServerAliveInterval 30\n\nHost *\n  IdentityFile ~/.ssh/id_rsa\n';
  const out = s.insertHostBlock(config, block);
  assert.ok(out.startsWith(`Include extra\nServerAliveInterval 30\n\n${block}\n\nHost *`));
  assert.equal(s.insertHostBlock('', block), `${block}\n`);
  assert.equal(s.insertHostBlock('Compression yes', block), `Compression yes\n\n${block}\n`);
});

test('nextProbe keeps the known login while the host uses the same key', () => {
  const old = { ok: true, login: 'me', stamp: 'a' };
  const failed = { ok: false, login: null };
  assert.deepEqual(s.nextProbe(old, failed, 'a'), { ok: false, login: 'me', stamp: 'a' });
  assert.deepEqual(s.nextProbe(old, failed, 'b'), { ok: false, login: null, stamp: 'b' });
  assert.deepEqual(s.nextProbe({ ok: true, login: 'me' }, failed, 'b'), { ok: false, login: 'me', stamp: 'b' }); // from before stamps
  assert.deepEqual(s.nextProbe(old, { ok: true, login: 'other' }, 'b'), { ok: true, login: 'other', stamp: 'b' });
  assert.deepEqual(s.nextProbe(undefined, failed, 'a'), { ok: false, login: null, stamp: 'a' });
});

test('removeHostBlock takes out only the block the setup added', () => {
  const block = s.serverHostBlock(serverFor('gitlab.com'), 'me', '~/.ssh/gitlab_me');
  const config = 'Compression yes\n\nHost gitlab-mine\n  HostName gitlab.com\n\nHost *\n  IdentityFile ~/.ssh/id_rsa\n';
  assert.deepEqual(s.removeHostBlock(s.insertHostBlock(config, block), 'gitlab-me'), { config, block });
  assert.deepEqual(s.removeHostBlock(`${block}\n`, 'gitlab-me'), { config: '', block });
  assert.equal(s.removeHostBlock(config, 'gitlab-mine'), null); // written by the user
  assert.equal(s.removeHostBlock(`${block}\n`, 'gitlab'), null);
});

test('replaceKeyFile changes the key only in the block the setup added', () => {
  const block = s.serverHostBlock(serverFor('gitlab.com'), 'me', '~/.ssh/gitlab_me');
  const config = `${block}\n\nHost mine\n  IdentityFile ~/.ssh/mine\n`;
  assert.equal(s.replaceKeyFile(config, 'gitlab-me', '~/.ssh/new'), config.replace('~/.ssh/gitlab_me', '~/.ssh/new'));
  assert.equal(s.replaceKeyFile(config, 'mine', '~/.ssh/new'), null);
});

test('a second account leaves the first one\'s block whole, and blocks split by 0.1.1 are still recognised', () => {
  const [a, b] = ['a', 'b'].map(login => s.serverHostBlock(serverFor('github.com'), login, `~/.ssh/github_${login}`));
  const both = s.insertHostBlock(s.insertHostBlock('# mine\nHost *\n  Compression yes\n', a), b);
  assert.equal(both, `${b}\n\n${a}\n\n# mine\nHost *\n  Compression yes\n`);
  assert.equal(s.removeHostBlock(both, 'github-a').block, a);

  const [comment, ...rest] = a.split('\n');
  const split = `${comment}\n${b}\n\n${rest.join('\n')}\n`;
  assert.deepEqual(s.removeHostBlock(split, 'github-a'), { config: `${comment}\n${b}\n\n`, block: rest.join('\n') });
  assert.match(s.replaceKeyFile(split, 'github-a', '~/.ssh/new'), /Host github-a\n.*\n.*\n.*\n  IdentityFile ~\/\.ssh\/new\n/);
  assert.equal(s.removeHostBlock(split.replace('Host github-a\n', 'Host github-a\n  ForwardAgent yes\n'), 'github-a'), null); // changed since
  assert.equal(s.removeHostBlock(split.replace('account a ', 'account c '), 'github-a'), null);
});
