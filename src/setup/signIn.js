'use strict';
// Step 1, second half, for GitHub (github.com or an Enterprise server): an account gh is signed in to, or a new sign-in through the browser.

const vscode = require('vscode');
const core = require('../core');
const { KEY_SCOPE } = require('../constants');
const { title } = require('./steps');
const { inTerminal } = require('../ui/terminal');

const { t } = core;

/** The login to set up, or null when cancelled or no new account signed in. */
async function signIn(accounts, server) {
  const signedIn = accounts.gh.accounts.filter(a => a.ok && core.same(a.host, server.host));
  if (signedIn.length) {
    const pick = await vscode.window.showQuickPick([
      ...signedIn.map(a => ({ label: `$(account)  ${a.login}`, login: a.login, detail: setupState(accounts, a) })),
      { label: `$(sign-in)  ${t('Sign in another account')}`, detail: t('In the browser, through gh') },
    ], { title: title(1, t('account')), placeHolder: t('Set up an account gh knows, or sign in a new one'), ignoreFocusOut: true });
    if (!pick) return null;
    if (pick.login) return pick.login;
  }
  const before = new Set(signedIn.map(a => a.login.toLowerCase()));
  vscode.window.showInformationMessage(t('In the terminal, press Enter to open GitHub and enter the code shown. Sign in as the account you are adding: if the browser is signed in to another one, use a private window.'));
  const added = () => accounts.gh.accounts.find(a => a.ok && core.same(a.host, server.host) && !before.has(a.login.toLowerCase()));
  const ok = await inTerminal(t('Sign in to {0}', server.host), 'gh',
    ['auth', 'login', '--hostname', server.host, '--web', '--git-protocol', 'https', '--scopes', KEY_SCOPE],
    async terminal => Boolean(terminal.exitStatus) && (await accounts.readGh(true), Boolean(added())));
  if (!ok) {
    vscode.window.showWarningMessage(t('No new account was signed in. To set up one gh already knows, run "Add an account" again and pick it.'));
    return null;
  }
  return added().login;
}

/** What is already set up for an account: its SSH host and commit email. */
function setupState(accounts, account) {
  const alias = accounts.aliasFor(account);
  const identity = core.identityOf(accounts.identities, account);
  return [alias ? `$(check) ${t('SSH host {0}', alias)}` : `$(circle-large-outline) ${t('no SSH key')}`,
    identity?.email ? `$(check) ${identity.email}` : `$(circle-large-outline) ${t('no commit email')}`].join('   ');
}

module.exports = { signIn };
