'use strict';
// Commit name and email: saved per account in the user settings, written to a repo's own git config.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const { run, firstLine } = require('../lib/run');
const { SETTINGS } = require('../constants');

/** Pick an account, then edit the commit name and email saved for it. */
async function pickIdentity(accounts) {
  const known = accounts.knownAccounts();
  if (known.length === 0) return void vscode.window.showWarningMessage('No account found yet: add one first');
  const pick = await vscode.window.showQuickPick(known.map(account => {
    const identity = core.identityOf(accounts.identities, account);
    return { label: accounts.label(account), description: identity ? `${identity.name} <${identity.email}>` : 'not set', account };
  }), { title: 'Commit name and email for', placeHolder: 'Account' });
  if (pick) await editIdentity(accounts, pick.account);
}

/** Ask for an account's name and email and save them; with apply, offer to use them in the open repo. */
async function editIdentity(accounts, account, { apply = true } = {}) {
  const label = accounts.label(account);
  const current = core.identityOf(accounts.identities, account) ?? {};
  const name = await vscode.window.showInputBox({
    title: `Commit name for ${label}`, value: current.name ?? accounts.repo?.name ?? '',
    validateInput: v => (!v.trim() ? 'A name' : core.hasControl(v) ? 'One line, please' : null),
  });
  if (name === undefined) return;
  const email = await vscode.window.showInputBox({
    title: `Commit email for ${label}`, value: current.email ?? '',
    validateInput: v => (core.isEmail(v) ? null : 'An email address'),
  });
  if (email === undefined) return;
  await saveIdentity(accounts, account, { name: name.trim(), email });
  const identity = accounts.identityFor(account);
  if (apply && core.sameAccount(accounts.state?.want, account) && !core.same(accounts.repo.email, identity.email)) {
    const yes = await vscode.window.showInformationMessage(`Commit as ${identity.email} in this repo?`, 'Yes');
    if (yes) await useIdentity(accounts, account);
  }
}

/** Save an account's identity under "host/login", replacing any saved under another spelling of it. */
async function saveIdentity(accounts, account, identity) {
  const identities = { ...accounts.identities };
  for (const key of Object.keys(identities)) if (core.sameAccount(core.parseAccountKey(key), account)) delete identities[key];
  identities[core.accountKey(account)] = identity;
  await vscode.workspace.getConfiguration(SETTINGS).update('identities', identities, vscode.ConfigurationTarget.Global);
  await accounts.refresh();
}

/** Set the account's name and email in this repo's own git config (never the global one). */
async function useIdentity(accounts, account) {
  const identity = accounts.identityFor(account);
  if (!identity || !(await writeIdentity(accounts.repo.root, identity))) return;
  await accounts.refresh();
  vscode.window.showInformationMessage(`Commits in ${path.basename(accounts.repo.root)} use ${identity.name} <${identity.email}>`);
}

/** Write user.name and user.email to a repo's local git config; false when git refused. */
async function writeIdentity(root, identity) {
  for (const [key, value] of [['user.name', identity.name], ['user.email', identity.email]]) {
    if (!value) continue;
    const r = await run('git', ['config', '--local', key, value], root);
    if (!r.ok) {
      vscode.window.showErrorMessage(`git config ${key}: ${firstLine(r.err)}`);
      return false;
    }
  }
  return true;
}

module.exports = { pickIdentity, editIdentity, saveIdentity, useIdentity, writeIdentity };
