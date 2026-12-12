'use strict';
// Step 1, second half, for github.com: an account gh is signed in to, or a new sign-in through the browser.

const vscode = require('vscode');
const core = require('../core');
const { GH_HOST, KEY_SCOPE } = require('../constants');
const { title } = require('./steps');
const { inTerminal } = require('../ui/terminal');

/** The login to set up, or null when cancelled or no new account signed in. */
async function signIn(accounts) {
  const signedIn = accounts.gh.accounts.filter(a => a.ok);
  if (signedIn.length) {
    const pick = await vscode.window.showQuickPick([
      ...signedIn.map(a => ({ label: `$(account)  ${a.login}`, login: a.login, detail: setupState(accounts, a.login) })),
      { label: '$(sign-in)  Sign in another account', detail: 'In the browser, through gh' },
    ], { title: title(1, 'account'), placeHolder: 'Set up an account gh knows, or sign in a new one', ignoreFocusOut: true });
    if (!pick) return null;
    if (pick.login) return pick.login;
  }
  const before = new Set(signedIn.map(a => a.login.toLowerCase()));
  vscode.window.showInformationMessage(
    'In the terminal, press Enter to open GitHub and enter the code shown. Sign in as the account you are adding: '
    + 'if the browser is signed in to another one, use a private window.');
  const added = () => accounts.gh.accounts.find(a => a.ok && !before.has(a.login.toLowerCase()));
  const ok = await inTerminal('Sign in to GitHub', 'gh',
    ['auth', 'login', '--hostname', GH_HOST, '--web', '--git-protocol', 'https', '--scopes', KEY_SCOPE],
    async () => (await accounts.readGh(true), Boolean(added())));
  if (!ok) {
    vscode.window.showWarningMessage('No new account was signed in. To set up one gh already knows, run "Add an account" again and pick it.');
    return null;
  }
  return added().login;
}

/** What is already set up for a login: its SSH host and commit email. */
function setupState(accounts, login) {
  const account = { host: 'github.com', login };
  const alias = accounts.aliasFor(account);
  const identity = core.identityOf(accounts.identities, account);
  return [alias ? `$(check) SSH host ${alias}` : '$(circle-large-outline) no SSH key',
    identity ? `$(check) ${identity.email}` : '$(circle-large-outline) no commit email'].join('   ');
}

module.exports = { signIn };
