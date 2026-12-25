'use strict';
// Signing glab or az in for one account, in a config folder of its own that terminals in the account's repos use.

const vscode = require('vscode');
const fs = require('fs');
const { t } = require('../core');
const { TOOLS, profileDir, markSignedIn } = require('../lib/cliProfiles');
const { run } = require('../lib/run');
const { inTerminal } = require('../ui/terminal');

const INSTALL = { glab: 'https://gitlab.com/gitlab-org/cli#installation', az: 'https://learn.microsoft.com/cli/azure/install-azure-cli' };

async function signInCli(accounts, account) {
  if (!account) {
    const usable = accounts.knownAccounts().filter(a => profileDir(accounts.serverOf(a), a));
    if (!usable.length) return void vscode.window.showInformationMessage(t('There is no GitLab or Azure DevOps account yet.'));
    account = (await vscode.window.showQuickPick(usable.map(a => ({ label: accounts.label(a), account: a })), { title: t('Sign in glab or az for') }))?.account;
  }
  const server = account && accounts.serverOf(account);
  const dir = account && profileDir(server, account);
  if (!dir) return;
  const { cmd, variable, signIn } = TOOLS[server.kind];
  if ((await run(cmd, ['--version'])).missing) {
    const install = t('Install {0}', cmd);
    const answer = await vscode.window.showErrorMessage(t('{0} isn\'t installed.', cmd), install);
    return void (answer && vscode.env.openExternal(vscode.Uri.parse(INSTALL[cmd])));
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const ok = await inTerminal(t('Sign in {0} as {1}', cmd, account.login), cmd, signIn(account.host),
    async terminal => terminal.exitStatus?.code === 0, { env: { [variable]: dir } });
  if (!ok) return void vscode.window.showWarningMessage(t('{0} didn\'t sign in: see the terminal', cmd));
  markSignedIn(server, account);
  await accounts.refresh();
  vscode.window.showInformationMessage(t('New terminals in repos that use {0} have {1} signed in as it.', accounts.label(account), cmd));
}

module.exports = { signInCli };
