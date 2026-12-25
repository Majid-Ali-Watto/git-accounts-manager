'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRemote, parseRemotes, pushRemoteName, displayRemote, hideCredentials, repoSlug, sshRemote } = require('../../src/core/remote');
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

test('parseRemote never returns a token, or anything else in the URL that is not a login', () => {
  for (const user of ['ghp_****', 'github_pat_abc', 'glpat-abc', 'x-access-token:abc', 'oauth2:abc', 'a%zz', 'a'.repeat(40), ':abc']) {
    const r = parseRemote(`https://${user}@github.com/Me/app.git`);
    assert.deepEqual([r.path, r.user, r.token], ['Me/app', null, true], user);
  }
  assert.equal(parseRemote('https://me%40work.example@bitbucket.org/Me/app').user, 'me@work.example');
  assert.equal(parseRemote('https://Me:secret@github.com/Me/app').user, 'Me');
});

test('displayRemote and hideCredentials hide secrets in URLs, and leave the rest', () => {
  assert.equal(displayRemote('https://ghp_abc@github.com/Me/app'), 'https://***@github.com/Me/app');
  assert.equal(displayRemote('https://Me:secret@github.com/Me/app'), 'https://***@github.com/Me/app');
  assert.equal(displayRemote('https://Me:se/cret@github.com/Me/app'), 'https://***@github.com/Me/app');
  for (const url of ['https://Me@github.com/Me/app', 'https://github.com/Me/app', 'git@github-me:Me/app.git', '/srv/app.git']) {
    assert.equal(displayRemote(url), url);
  }
  assert.equal(hideCredentials('fatal: https://a:b@x.example/r and https://y.example'), 'fatal: https://***@x.example/r and https://y.example');
});

test('parseRemotes and pushRemoteName follow git', () => {
  const out = 'origin\thttps://x.example/a b.git (fetch)\norigin\tgit@h:a/b (push)\norigin\tgit@h2:a/b (push)\nup\t/srv/x (fetch) [blob:none]\nup\t/srv/x (push)\n';
  assert.deepEqual(parseRemotes(out), [{ name: 'origin', fetch: 'https://x.example/a b.git', pushUrls: ['git@h:a/b', 'git@h2:a/b'] },
    { name: 'up', fetch: '/srv/x', pushUrls: ['/srv/x'] }]);
  const names = ['origin', 'up', 'me'];
  const branch = ['branch.main.remote', 'up'];
  assert.equal(pushRemoteName(names, [], 'main'), 'origin');
  assert.equal(pushRemoteName(names, [branch], 'main'), 'up');
  assert.equal(pushRemoteName(names, [branch, ['remote.pushdefault', 'me']], 'main'), 'me');
  assert.equal(pushRemoteName(names, [branch, ['remote.pushdefault', 'me'], ['branch.main.pushremote', 'origin']], 'main'), 'origin');
  assert.equal(pushRemoteName(['fork'], [], ''), 'fork');
});
