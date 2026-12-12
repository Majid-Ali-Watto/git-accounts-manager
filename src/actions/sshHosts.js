'use strict';
// Testing SSH hosts, naming the account behind one, trusting host keys, and opening the ssh config.

const vscode = require('vscode');
const core = require('../core');
const { SSH_CONFIG } = require('../constants');
const { trustHost } = require('./hostKeys');

/** Test hosts (all by default) with a progress notification, then list what each signs in as; pick one to fix it. */
async function showHosts(accounts, aliases) {
  const results = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: 'Testing SSH hosts…' }, () => accounts.testHosts(aliases));
  await accounts.refresh();
  if (results.length === 0) return void vscode.window.showInformationMessage('No SSH host reaches a known git server yet.');
  const pick = await vscode.window.showQuickPick(results.map(r => hostItem(accounts, r)),
    { placeHolder: 'Which account each SSH host signs in as · pick one to fix or rename it' });
  if (pick?.action) await pick.action();
}

function hostItem(accounts, r) {
  const where = r.server ? ` · ${r.server.name}` : '';
  if (r.ok && r.login) {
    return { label: `$(pass)  ${r.alias}`, description: `${r.login}${where}`, action: () => nameHost(accounts, r.alias, r.login) };
  }
  if (r.ok) {
    return { label: `$(question)  ${r.alias}`, description: `signs in${where}`,
      detail: `${r.server?.name ?? 'The server'} doesn't say which account: pick to name it`, action: () => nameHost(accounts, r.alias) };
  }
  if (/host key verification failed/i.test(r.error) && r.server) {
    return { label: `$(error)  ${r.alias}`, description: `host key not trusted${where}`, detail: 'Pick to check and trust the host key',
      action: async () => (await trustHost(r.alias, r.server)) && showHosts(accounts, [r.alias]) };
  }
  return { label: `$(error)  ${r.alias}`, description: `${r.error}${where}`,
    detail: r.before ? `Last signed in as ${r.before}: a key with a passphrase needs ssh-add first` : undefined };
}

/** Give a name to the account a host signs in as (servers like Azure DevOps and Bitbucket don't say). */
async function nameHost(accounts, alias, current) {
  const login = await vscode.window.showInputBox({
    title: `Account behind SSH host ${alias}`, value: current ?? '',
    prompt: 'Your username on that server (or a name for an Azure DevOps account, such as work)',
    validateInput: v => (core.isLogin(v) ? null : 'Letters, digits, ".", "_" or "-"'),
  });
  if (!login) return;
  await accounts.remember(alias, login);
  await accounts.refresh();
}

async function openSshConfig() {
  try {
    await vscode.window.showTextDocument(vscode.Uri.file(SSH_CONFIG));
  } catch {
    vscode.window.showWarningMessage(`${SSH_CONFIG} doesn't exist yet`);
  }
}

module.exports = { showHosts, nameHost, openSshConfig };
