'use strict';
// Commit name and email: saved per account in the user settings, written to a repo's own git config.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const { SETTINGS } = require('../constants');
const { writeConfig } = require('./gitConfig');

const { t } = core;

/** Pick one of the known accounts, showing the identity saved for each; undefined when cancelled or there are none. */
async function pickAccount(accounts, title) {
  const known = accounts.knownAccounts();
  if (known.length === 0) return void vscode.window.showWarningMessage(t('No account found yet: add one first'));
  const pick = await vscode.window.showQuickPick(known.map(account => ({ account, label: accounts.label(account),
    description: core.identityText(core.identityOf(accounts.identities, account)) || t('not set') })), { title, placeHolder: t('Account') });
  return pick?.account;
}

/** Pick an account, then edit the commit name and email saved for it. */
async function pickIdentity(accounts) {
  const account = await pickAccount(accounts, t('Commit name and email for'));
  if (account) await editIdentity(accounts, account);
}

/** Ask for an account's name and email and save them; with apply, offer to use them in the open repo. */
async function editIdentity(accounts, account, { apply = true } = {}) {
  const label = accounts.label(account);
  const current = core.identityOf(accounts.identities, account) ?? {};
  const name = await vscode.window.showInputBox({
    title: t('Commit name for {0}', label), value: current.name ?? accounts.repo?.name ?? '',
    validateInput: v => (!v.trim() ? t('A name') : core.hasControl(v) ? t('One line, please') : null),
  });
  if (name === undefined) return;
  const email = await vscode.window.showInputBox({
    title: t('Commit email for {0}', label), value: current.email ?? '',
    validateInput: v => (core.isEmail(v) ? null : t('An email address')),
  });
  if (email === undefined) return;
  await saveIdentity(accounts, account, { ...current, name: name.trim(), email });
  if (apply) await offerIdentity(accounts, account);
}

/** Offer an account's identity to the open repo, when the repo uses the account but another identity. */
async function offerIdentity(accounts, account) {
  const { repo } = accounts; // the question may be answered after another repo is opened
  const identity = accounts.identityFor(account);
  if (!core.sameAccount(accounts.state?.want, account)) return;
  if (!core.identityDiffers(repo, identity) && !accounts.state.signing) return;
  const yes = t('Yes');
  const answer = await vscode.window.showInformationMessage(
    t('Commit as {0} in {1}?', core.identityText(identity) || account.login, path.basename(repo.root)), yes);
  if (answer === yes) await useIdentity(accounts, account, repo);
}

/** Save an account's identity under "host/login", replacing any saved under another spelling of it. */
async function saveIdentity(accounts, account, identity) {
  const identities = { ...accounts.identities };
  for (const key of Object.keys(identities)) if (core.sameAccount(core.parseAccountKey(key), account)) delete identities[key];
  identities[core.accountKey(account)] = identity;
  await vscode.workspace.getConfiguration(SETTINGS).update('identities', identities, vscode.ConfigurationTarget.Global);
  await accounts.refresh();
}

/** Set the account's name, email and signing key in a repo's (the open one's) own git config (never the global one). */
async function useIdentity(accounts, account, repo = accounts.repo) {
  const identity = core.identityFor(accounts.identities, account, repo.project);
  if (!identity || !(await writeIdentity(repo.root, identity))) return;
  const signing = core.judgeSigning(repo.signing, account, identity, accounts.identities);
  if (signing && !(await writeConfig(repo.root, signing.config))) return;
  await accounts.refresh();
  vscode.window.showInformationMessage(t('Commits in {0} use {1}', path.basename(repo.root), core.identityText(identity) || account.login));
}

/** Write user.name and user.email to a repo's local git config; false when git refused. */
function writeIdentity(root, identity) {
  return writeConfig(root, [['user.name', identity.name], ['user.email', identity.email]].filter(([, value]) => value));
}

module.exports = { pickAccount, pickIdentity, editIdentity, offerIdentity, saveIdentity, useIdentity, writeIdentity };
