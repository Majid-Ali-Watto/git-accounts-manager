'use strict';
// Step 3: commit name and email for the account; on github.com, suggested from its GitHub profile.

const vscode = require('vscode');
const core = require('../core');
const gh = require('../lib/gh');
const { saveIdentity } = require('../actions/identity');
const { title } = require('./steps');

/** The saved or newly entered identity, or null when cancelled. */
async function setUpIdentity(accounts, account, server) {
  const saved = core.identityOf(accounts.identities, account);
  if (saved?.name && saved?.email) return saved;
  const profile = core.same(account.host, 'github.com') ? await readGitHubProfile(account.login) : {};
  const name = await vscode.window.showInputBox({
    title: title(3, 'commit name'), prompt: 'Shown as the author of your commits',
    value: saved?.name ?? profile.name ?? accounts.repo?.name ?? account.login, ignoreFocusOut: true,
    validateInput: v => (!v.trim() ? 'A name' : core.hasControl(v) ? 'One line, please' : null),
  });
  if (name === undefined) return null;
  const email = await pickEmail(account, server, profile);
  if (!email) return null;
  const identity = { name: name.trim(), email };
  await saveIdentity(accounts, account, identity);
  return identity;
}

/** The login's GitHub profile ({id, login, name, email}), or {} when offline. */
async function readGitHubProfile(login) {
  const user = await gh.withToken(await gh.token(login), ['api', 'user']);
  try {
    return JSON.parse(user.out);
  } catch {
    return {}; // offline: suggest the login, ask for the email
  }
}

/** On GitHub, offer the private noreply address and the public profile email; anywhere, another address. */
async function pickEmail(account, server, profile) {
  const emails = [];
  if (profile.id) {
    emails.push({ label: core.noreplyEmail(profile.id, profile.login ?? account.login), description: 'private · recommended',
      detail: `GitHub links the commits to ${account.login} without showing your address` });
  }
  if (profile.email) emails.push({ label: profile.email, description: 'public email on your profile' });
  if (emails.length) {
    emails.push({ label: '$(edit)  Another address…', other: true });
    const pick = await vscode.window.showQuickPick(emails, { title: title(3, 'commit email'), ignoreFocusOut: true });
    if (!pick) return null;
    if (!pick.other) return pick.label;
  }
  return vscode.window.showInputBox({ title: title(3, 'commit email'), ignoreFocusOut: true,
    prompt: `An address on your ${server.name} account, so ${server.name} links the commits to it`,
    validateInput: v => (core.isEmail(v) ? null : 'An email address') });
}

module.exports = { setUpIdentity };
