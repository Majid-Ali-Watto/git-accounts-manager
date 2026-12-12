'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRemote, repoSlug, sshRemote } = require('../../src/core/remote');
const { serverFor } = require('../../src/core/providers');

test('parseRemote reads scp, ssh:// and https remotes', () => {
  assert.deepEqual(parseRemote('git@github-personal:Me/shadowdev.git\n'),
    { protocol: 'ssh', host: 'github-personal', path: 'Me/shadowdev', user: null });
  assert.deepEqual(parseRemote('ssh://git@ssh.github.com:443/Org/app'),
    { protocol: 'ssh', host: 'ssh.github.com', path: 'Org/app', user: null });
  assert.deepEqual(parseRemote('https://gitlab.com/group/sub/app.git'),
    { protocol: 'https', host: 'gitlab.com', path: 'group/sub/app', user: null });
  assert.equal(parseRemote('https://Me@bitbucket.org/Me/app.git').user, 'Me');
  assert.equal(parseRemote('/srv/git/app.git'), null);
  assert.equal(parseRemote('https://github.com/Org'), null);
});

test('repoSlug reads Azure DevOps SSH, HTTPS and visualstudio.com paths', () => {
  const azure = serverFor('dev.azure.com');
  const slug = url => repoSlug(azure, parseRemote(url));
  assert.equal(slug('git@ssh.dev.azure.com:v3/org/My%20Project/repo'), 'org/My%20Project/repo');
  assert.equal(slug('https://org@dev.azure.com/org/proj/_git/repo'), 'org/proj/repo');
  assert.equal(slug('https://org.visualstudio.com/DefaultCollection/proj/_git/repo'), 'org/proj/repo');
  assert.equal(slug('https://dev.azure.com/org/proj'), null);
  assert.equal(repoSlug(serverFor('gitlab.com'), parseRemote('git@gitlab.com:group/sub/app.git')), 'group/sub/app');
});

test('sshRemote builds each server\'s SSH URL through an alias', () => {
  assert.equal(sshRemote(serverFor('github.com'), 'github-work', 'Org/app'), 'git@github-work:Org/app.git');
  assert.equal(sshRemote(serverFor('dev.azure.com'), 'azure-work', 'org/proj/repo'), 'git@azure-work:v3/org/proj/repo');
});
