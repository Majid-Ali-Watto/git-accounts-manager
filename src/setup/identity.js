'use strict';
// Step 3: commit name and email for the account; on GitHub, suggested from its profile.

const vscode = require('vscode');
const core = require('../core');
const gh = require('../lib/gh');
const { saveIdentity } = require('../actions/identity');
const { title } = require('./steps');

const { t } = core;

/** The saved or newly entered identity, or null when cancelled. */
async function setUpIdentity(accounts, account, server) {
  const saved = core.identityOf(accounts.identities, account);
  if (saved?.name && saved?.email) return saved;
  const profile = accounts.ghAccount(account)?.ok ? await readGitHubProfile(account) : {};
  const name = await vscode.window.showInputBox({
    title: title(3, t('commit name')), prompt: t('Shown as the author of your commits'),
    value: saved?.name ?? profile.name ?? accounts.repo?.name ?? account.login, ignoreFocusOut: true,
    validateInput: v => (!v.trim() ? t('A name') : core.hasControl(v) ? t('One line, please') : null),
  });
  if (name === undefined) return null;
  const email = await pickEmail(account, server, profile);
  if (!email) return null;
  const identity = { ...saved, name: name.trim(), email };
  await saveIdentity(accounts, account, identity);
  return identity;
}

/** An account's GitHub profile ({id, login, name, email}), or {} when offline. */
async function readGitHubProfile(account) {
  const user = await gh.runAs(account, ['api', 'user']);
  try {
    return JSON.parse(user.out);
  } catch {
    return {}; // offline: suggest the login, ask for the email
  }
}

/** On GitHub, offer the private noreply address and the public profile email; anywhere, another address. */
async function pickEmail(account, server, profile) {
  const emails = [];
  if (profile.id && account.host === 'github.com') { // Enterprise servers may not have such addresses
    emails.push({ label: core.noreplyEmail(profile.id, profile.login ?? account.login), description: t('private · recommended'),
      detail: t('GitHub links the commits to {0} without showing your address', account.login) });
  }
  if (profile.email) emails.push({ label: profile.email, description: t('public email on your profile') });
  if (emails.length) {
    emails.push({ label: `$(edit)  ${t('Another address…')}`, other: true });
    const pick = await vscode.window.showQuickPick(emails, { title: title(3, t('commit email')), ignoreFocusOut: true });
    if (!pick) return null;
    if (!pick.other) return pick.label;
  }
  return vscode.window.showInputBox({ title: title(3, t('commit email')), ignoreFocusOut: true,
    prompt: t('An address on your {0} account, so {0} links the commits to it', server.name),
    validateInput: v => (core.isEmail(v) ? null : t('An email address')) });
}

module.exports = { setUpIdentity };
