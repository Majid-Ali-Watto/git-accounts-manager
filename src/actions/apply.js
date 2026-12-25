'use strict';
// Making a repo's remotes, commit identity, signing, guard and gh all use one account.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const gh = require('../lib/gh');
const { install } = require('../lib/hooks');
const { firstLine } = require('../lib/run');
const { readProjectFile } = require('../lib/projectFile');
const { reportErrors } = require('../log');
const { SETTINGS } = require('../constants');
const { writeConfig } = require('./gitConfig');
const { fixCommits } = require('./commits');
const identity = require('./identity');
const { setRemote } = require('./remote');
const { snapshot, undo } = require('./undo');

const { t } = core;

/**
 * Apply an account to the open repo without any message, and say what happened, as {done, todo, before (for undo)}.
 * bulk leaves out what isn't about this repo alone, or would ask: gh's account, and an identity that isn't saved yet.
 */
async function applyQuietly(accounts, account, { before, bulk = false } = {}) {
  before ??= await snapshot(accounts);
  const done = [];
  const todo = [];
  const { repo, state } = accounts;
  await fixRemotes(accounts, account, done, todo);
  if (!accounts.identityFor(account) && !bulk) await identity.editIdentity(accounts, account, { apply: false });
  const wanted = core.identityFor(accounts.identities, account, repo.project);
  if (!wanted) todo.push(t('no commit name and email saved for {0}', accounts.label(account)));
  if (core.identityDiffers(repo, wanted) && (await identity.writeIdentity(repo.root, wanted))) {
    done.push(t('commits by {0}', core.identityText(wanted)));
  }
  const signing = core.judgeSigning(repo.signing, account, wanted, accounts.identities);
  if (signing && (await writeConfig(repo.root, signing.config))) {
    done.push(wanted?.signingKey ? t('signed with {0}', wanted.signingKey) : t('no longer signed with another account\'s key'));
  }
  if (repo.guard === false && !(await install(repo.root)).shared) done.push(t('guard back in place'));
  if (!bulk && core.isGitHub(accounts.serverOf(account))) await switchGhFor(accounts, account, done, todo);
  return { done, todo, before, state };
}

/** Point the push remote, and other remotes that push as another account on the same server, at the account's SSH host. */
async function fixRemotes(accounts, account, done, todo) {
  const { repo, state } = accounts;
  if (!state?.server) return;
  if (!core.same(state.server.host, account.host)) {
    return void todo.push(t('{0} is on {1}, not {2}', repo.remoteName, state.server.host, account.host));
  }
  const names = [...(core.sameAccount(state.account, account) ? [] : [repo.remoteName]),
    ...state.others.filter(o => o.login && !o.https && core.same(o.server.host, account.host) && !core.same(o.login, account.login)).map(o => o.name)];
  if (!names.length) return;
  const alias = accounts.aliasFor(account);
  if (!alias) return void todo.push(t('no SSH host signs in as {0} (add the account, or run "Test SSH hosts")', accounts.label(account)));
  for (const name of names) {
    const error = await setRemote(accounts, alias, name);
    if (error) todo.push(error);
    else done.push(t('{0} uses {1}', name, alias));
  }
}

async function switchGhFor(accounts, account, done, todo) {
  const { host, login } = account;
  const variable = gh.tokenVariable(host);
  if (variable) return void todo.push(t('{0} is set, so gh ignores account switches', variable));
  if (core.same(accounts.gh.active[host], login) || (host !== 'github.com' && accounts.gh.missing)) return;
  if (!accounts.ghAccount(account)?.ok) return void todo.push(t('gh isn\'t signed in as {0}', login));
  const r = await gh.switchTo(account);
  if (r.ok) done.push(t('gh signed in as {0}', login));
  else todo.push(`gh auth switch: ${firstLine(r.err)}`);
}

/**
 * Apply an account to the open repo, then say what was done and what is left, with an Undo back to before (a snapshot,
 * taken here when not given).
 */
async function applyAccount(accounts, account, given) {
  accounts.keepGh.delete(accounts.repo.root);
  const { repo } = accounts;
  const { done, todo, before } = await applyQuietly(accounts, account, { before: given });
  await accounts.refresh({ gh: true });
  const same = accounts.repo?.root === repo.root;
  if (!todo.length && same) todo.push(...accounts.state.problems); // such as a .git-account file that can't be read
  const wrong = same ? accounts.state.commits.length : 0;
  if (wrong) todo.push(wrong === 1 ? t('1 unpushed commit uses another email') : t('{0} unpushed commits use another email', wrong));
  const changed = done.length > 0 || readProjectFile(repo.root) !== before.file;
  const actions = [
    same && accounts.repo.project?.error && [t('Open {0}', accounts.repo.project.folder ? t('settings') : core.PROJECT_FILE), () => openProjectFile(accounts)],
    wrong && [t('Fix commits…'), () => fixCommits(accounts)],
    changed && [t('Undo'), () => undo(accounts, before)],
  ].filter(Boolean);
  const name = path.basename(repo.root);
  const label = accounts.label(account);
  const text = done.length ? t('{0} uses {1}: {2}', name, label, done.join(', ')) : t('{0} uses {1}', name, label);
  const show = todo.length ? 'showWarningMessage' : 'showInformationMessage';
  // not awaited: the message can stay open long after this is done
  vscode.window[show](todo.length ? t('{0}. Still to do: {1}', text, todo.join('; ')) : text, ...actions.map(([button]) => button))
    .then(answer => reportErrors(async () => actions.find(([button]) => button === answer)?.[1]()));
}

async function openProjectFile(accounts) {
  const { project } = accounts.repo;
  if (project?.folder) return void vscode.commands.executeCommand('workbench.action.openSettings', `${SETTINGS}.folderAccounts`);
  await vscode.window.showTextDocument(vscode.Uri.file(project.file));
}

module.exports = { applyAccount, applyQuietly, openProjectFile };
