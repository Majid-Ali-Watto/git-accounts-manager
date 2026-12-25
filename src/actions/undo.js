'use strict';
// Going back to how a repo and gh were before an account was applied to them.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const core = require('../core');
const gh = require('../lib/gh');
const { run, firstLine } = require('../lib/run');
const { readProjectFile, writeProjectFile } = require('../lib/projectFile');

const { t } = core;
const KEYS = ['user.name', 'user.email', 'user.signingkey', 'gpg.format', 'commit.gpgsign']; // and the remotes' URLs

const readKey = async (root, key) => (await run('git', ['config', '--local', '-z', '--get-all', key], root)).out.split('\0').slice(0, -1);

/** The open repo's git config values, its project file's text and gh's accounts, for undo(). Kept in memory only. */
async function snapshot(accounts) {
  const { root, remoteName, otherRemotes } = accounts.repo;
  const keys = [...KEYS, ...[remoteName, ...otherRemotes.map(r => r.name)].flatMap(name => [`remote.${name}.url`, `remote.${name}.pushurl`])];
  return {
    root,
    config: await Promise.all(keys.map(async key => [key, await readKey(root, key)])),
    file: readProjectFile(root),
    ghActive: accounts.gh.active,
  };
}

/** Put back whatever differs from a snapshot, and return what failed. Identities saved in the settings stay. */
async function restore(accounts, before) {
  const { root } = before;
  const failed = [];
  const attempt = async (what, promise) => {
    const r = await promise;
    if (!r.ok) failed.push(`${what}: ${core.hideCredentials(firstLine(r.err))}`);
  };
  for (const [key, old] of before.config) {
    const now = await readKey(root, key);
    if (now.join('\0') === old.join('\0')) continue;
    if (now.length) await attempt(key, run('git', ['config', '--local', '--unset-all', key], root));
    for (const value of old) await attempt(key, run('git', ['config', '--local', '--add', key, value], root));
  }
  if (readProjectFile(root) !== before.file) {
    if (before.file === null) fs.rmSync(path.join(root, core.PROJECT_FILE), { force: true });
    else writeProjectFile(root, before.file);
  }
  return { failed, attempt };
}

/** Undo what applying an account did to a repo and to gh, and say so. */
async function undo(accounts, before) {
  const { failed, attempt } = await restore(accounts, before);
  for (const [host, login] of Object.entries(before.ghActive)) {
    if (core.same(login, accounts.gh.active[host])) continue;
    accounts.keepGh.set(before.root, { host, login }); // or following the project would switch it straight back
    await attempt('gh auth switch', gh.switchTo({ host, login }));
  }
  await accounts.refresh({ gh: true });
  const name = path.basename(before.root);
  if (failed.length) vscode.window.showErrorMessage(t('Couldn\'t undo everything in {0}: {1}', name, failed.join('; ')));
  else vscode.window.showInformationMessage(t('{0} is back to how it was', name));
}

module.exports = { snapshot, restore, undo };
