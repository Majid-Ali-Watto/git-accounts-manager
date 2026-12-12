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
Match host x
  HostName ignored
Host github.com
`;
  assert.deepEqual(s.sshHosts(config), [
    { alias: 'github-work', hostName: 'ssh.github.com' },
    { alias: 'github-personal', hostName: 'github.com' },
    { alias: 'gp', hostName: 'github.com' },
    { alias: 'server', hostName: 'example.org' },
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
