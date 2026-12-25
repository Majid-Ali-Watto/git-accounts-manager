'use strict';
// The parts that work on real repos: the guard's hooks, rewriting commits, finding repos, and git's own folder rules.

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'gag-git-')));
const at = (...parts) => path.join(home, ...parts);
Object.assign(process.env, { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: at('.config'), GIT_CONFIG_GLOBAL: at('.gitconfig'), GIT_CONFIG_NOSYSTEM: '1' });
fs.mkdirSync(at('.config'));
fs.writeFileSync(at('.gitconfig'), '[user]\n\tname = Global\n\temail = global@x.example\n[init]\n\tdefaultBranch = main\n');

const { install, uninstall, isInstalled } = require('../../src/lib/hooks');
const { changeIdentity, moveHead } = require('../../src/lib/history');
const { findRepos } = require('../../src/lib/findRepos');
const includes = require('../../src/lib/includes');
const core = require('../../src/core');

test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const call = (dir, args, env) => spawnSync('git', args, { cwd: at(dir), encoding: 'utf8', env: { ...process.env, ...env } });
function git(dir, ...args) {
  const r = call(dir, args);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
function repo(name) {
  fs.mkdirSync(at(name), { recursive: true });
  git(name, 'init', '-q');
  return at(name);
}
const commit = (dir, subject, email, ...more) => git(dir, '-c', `user.email=${email}`, '-c', 'user.name=N', 'commit', '-q', '--allow-empty', '-m', subject, ...more);

test('the guard stops the wrong commit and push, and lets the right ones through', async () => {
  const root = repo('guard');
  fs.writeFileSync(path.join(root, '.git/hooks/pre-commit'), '#!/bin/sh\necho "own hook ran" >&2\n', { mode: 0o755 });
  await install(root);
  assert.equal(await isInstalled(root), true);
  const server = core.serverFor('github.com');
  const endpoints = Object.fromEntries([['gh-me', 'me'], ['gh-work', 'work'], ['github.com', null]].map(([alias, login]) => [alias, { alias, login, server }]));
  const values = core.guardValues({ want: { host: 'github.com', login: 'me' }, identity: { email: 'Me@x.example' }, server, endpoints, usesGh: true });
  assert.equal(call('guard', ['commit', '-q', '--allow-empty', '-m', 'before it is set up']).status, 0);
  for (const [key, value] of values) git('guard', 'config', '--add', `git-accounts-manager.${key}`, value);

  const wrong = call('guard', ['commit', '-q', '--allow-empty', '-m', 'x']);
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.stderr, /this commit would use global@x\.example, not Me@x\.example/);
  assert.equal(call('guard', ['commit', '-q', '--allow-empty', '-m', 'x', '--no-verify']).status, 0);
  const right = call('guard', ['-c', 'user.email=me@X.example', 'commit', '-q', '--allow-empty', '-m', 'x']);
  assert.equal(right.status, 0, right.stderr);
  assert.match(right.stderr, /own hook ran/);

  const push = (url, env) => {
    fs.writeFileSync(at('refs'), 'refs/heads/main a refs/heads/main b\n');
    const r = call('guard', ['hook', 'run', `--to-stdin=${at('refs')}`, 'pre-push', '--', 'origin', url], env); // git finds sh, on Windows too
    return [r.status, r.stderr];
  };
  assert.equal(push('git@gh-me:o/r.git')[0], 0);
  assert.equal(push('ssh://git@gh-me:22/o/r.git')[0], 0);
  const [status, message] = push('git@GH-work:o/r.git');
  assert.equal(status, 1);
  assert.match(message, /origin pushes through SSH host gh-work, which signs in as work/);
  const [unknown, note] = push('git@github.com:o/r.git');
  assert.equal(unknown, 0);
  assert.match(note, /can't tell which account SSH host github\.com/);
  assert.deepEqual([push('/srv/x.git'), push('git@elsewhere:o/r'), push('https://gitlab.com/o/r')], [[0, ''], [0, ''], [0, '']]);
  assert.equal(push('https://me@github.com/o/r')[0], 0);
  const [secret, said] = push('https://ghp_secret:x@github.com/o/r');
  assert.equal(secret, 1);
  assert.doesNotMatch(said, /secret/);
  fs.mkdirSync(at('bin'), { recursive: true });
  fs.writeFileSync(at('bin/gh'), '#!/bin/sh\necho "$FAKE_GH"\n', { mode: 0o755 });
  const PATH = `${at('bin')}${path.delimiter}${process.env.PATH}`;
  assert.match(push('https://github.com/o/r', { PATH, FAKE_GH: 'work' })[1], /gh is signed in as work, and origin pushes with it/);
  assert.equal(push('https://github.com/o/r', { PATH, FAKE_GH: 'ME' })[0], 0);

  await uninstall(root);
  assert.equal(await isInstalled(root), false);
  assert.equal(fs.readFileSync(path.join(root, '.git/hooks/pre-commit'), 'utf8'), '#!/bin/sh\necho "own hook ran" >&2\n');
  assert.equal(fs.existsSync(path.join(root, '.git/hooks/pre-push')), false);
});

test('the guard leaves shared hooks and scripts it can\'t extend alone', async () => {
  const root = repo('husky');
  fs.mkdirSync(path.join(root, '.husky/_'), { recursive: true });
  git('husky', 'config', 'core.hooksPath', '.husky/_');
  assert.equal((await install(root)).shared, true);
  assert.equal(await isInstalled(root), false);
  for (const hook of ['pre-commit', 'pre-push']) fs.writeFileSync(path.join(root, '.husky', hook), `${core.hookLine(hook)}\n`);
  assert.equal(await isInstalled(root), true);

  const python = repo('python');
  fs.writeFileSync(path.join(python, '.git/hooks/pre-push'), '#!/usr/bin/env python3\n');
  await assert.rejects(install(python), /isn't a shell script/);
  assert.equal(fs.existsSync(path.join(python, '.git/hooks/pre-commit')), false);
});

test('changeIdentity rewrites unpushed commits, merges included, without touching files or pushed commits', async () => {
  const root = repo('history');
  commit('history', 'pushed', 'wrong@x');
  git('history', 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  commit('history', 'one', 'wrong@x');
  git('history', 'checkout', '-q', '-b', 'side');
  commit('history', 'on the side', 'other@x');
  git('history', 'checkout', '-q', 'main');
  commit('history', 'two é\n\nbody', 'right@x');
  git('history', '-c', 'user.name=N', '-c', 'user.email=wrong@x', 'merge', '-q', '--no-ff', '-m', 'merge', 'side');
  fs.writeFileSync(path.join(root, 'staged'), 'x');
  git('history', 'add', 'staged');

  const log = () => git('history', 'log', '--topo-order', '--reverse', '--format=%s|%ae|%ce|%at|%T');
  const before = log().split('\n');
  const shas = git('history', 'log', '--format=%H %ae %s', 'HEAD', '--not', '--remotes').split('\n').filter(l => l.includes('wrong@x')).map(l => l.split(' ')[0]);
  const old = git('history', 'rev-parse', 'HEAD');
  const { from, to } = await changeIdentity(root, shas, { name: 'Zoë', email: 'zoe@x' });
  assert.equal(from, old);
  assert.equal(git('history', 'rev-parse', 'main'), to);
  assert.deepEqual(log().split('\n').sort(), before.map(l => (l.startsWith('pushed') ? l : l.replaceAll('wrong@x', 'zoe@x'))).sort());
  assert.equal(git('history', 'log', '-1', '--format=%an %P').split(' ').length, 3);
  assert.equal(git('history', 'status', '--porcelain'), 'A  staged');
  git('history', 'fsck', '--strict');

  await assert.rejects(changeIdentity(root, [git('history', 'rev-parse', 'origin/main')], { email: 'z@x' }), /are pushed/);
  await moveHead(root, from, to);
  assert.equal(git('history', 'rev-parse', 'HEAD'), old);
  await assert.rejects(moveHead(root, from, to), /update-ref/);
  fs.writeFileSync(path.join(root, '.git/MERGE_HEAD'), old);
  await assert.rejects(changeIdentity(root, shas, { email: 'z@x' }), /in progress/);
});

test('findRepos finds nested repos and worktrees, and skips dependencies', async () => {
  for (const dir of ['w/a/.git', 'w/a/nested/.git', 'w/node_modules/x/.git', 'w/.hidden/x/.git', 'w/1/2/3/4/5/.git']) fs.mkdirSync(at(dir), { recursive: true });
  fs.mkdirSync(at('w/tree'));
  fs.writeFileSync(at('w/tree/.git'), 'gitdir: x');
  assert.deepEqual(await findRepos([at('w'), at('w/a')]), [at('w/a'), at('w/a/nested'), at('w/tree')]);
  assert.deepEqual(await findRepos([at('w')], { maxDirs: 1 }), []);
});

test('folder rules in git: the longest folder wins, and only this extension\'s lines go away', async () => {
  git('.', 'config', '--global', 'includeIf.gitdir:~/own/.path', '~/own.gitconfig');
  const before = fs.readFileSync(at('.gitconfig'), 'utf8');
  repo('rules/deep/r');
  repo('rules/r');
  const rule = (folder, email) => ({ folder, values: [['user.email', email]] });
  const email = dir => git(dir, 'config', 'user.email');
  await includes.sync([rule('~/rules/deep', 'deep@x'), rule(at('rules'), 'rules@x')]);
  assert.deepEqual([email('rules/deep/r'), email('rules/r'), email('guard')], ['deep@x', 'rules@x', 'global@x.example']);
  await includes.sync([rule(at('rules'), 'new@x')]);
  assert.deepEqual([email('rules/deep/r'), email('rules/r')], ['new@x', 'new@x']);
  assert.equal(fs.readdirSync(at('.config/git-accounts-manager/folders')).length, 1);
  await includes.sync([]);
  assert.equal(fs.readFileSync(at('.gitconfig'), 'utf8').trim(), before.trim());
  assert.equal(email('rules/r'), 'global@x.example');
});
