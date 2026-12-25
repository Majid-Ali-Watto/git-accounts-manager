'use strict';
// Testing SSH hosts, naming the account behind one, trusting host keys, and opening the ssh config.

const vscode = require('vscode');
const core = require('../core');
const ssh = require('../lib/ssh');
const { SSH_CONFIG } = require('../constants');
const { log } = require('../log');
const { trustHost } = require('./hostKeys');
const { copyPublicKey, openKeySettings, addToAgent } = require('./sshKeys');

const { t } = core;

/** Test hosts (all by default) with a progress notification, then list what each signs in as; pick one to fix it. */
async function showHosts(accounts, aliases) {
  const results = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: t('Testing SSH hosts…') }, () => accounts.testHosts(aliases));
  await accounts.refresh();
  if (results.length === 0) return void vscode.window.showInformationMessage(t('No SSH host reaches a known git server yet.'));
  const pick = await vscode.window.showQuickPick(results.map(r => hostItem(accounts, r)),
    { placeHolder: t('Which account each SSH host signs in as · pick one to fix or rename it') });
  if (pick?.action) await pick.action();
}

function hostItem(accounts, r) {
  const where = r.server ? ` · ${r.server.name}` : '';
  if (r.ok && r.login) {
    return { label: `$(pass)  ${r.alias}`, description: `${r.login}${where}`, action: () => nameHost(accounts, r.alias, r.login) };
  }
  if (r.ok) {
    return { label: `$(question)  ${r.alias}`, description: `${t('signs in')}${where}`,
      detail: t('{0} doesn\'t say which account: pick to name it', r.server.name), action: () => nameHost(accounts, r.alias) };
  }
  if (/host key verification failed/i.test(r.error) && r.server) {
    return { label: `$(error)  ${r.alias}`, description: `${t('host key not trusted')}${where}`, detail: t('Pick to check and trust the host key'),
      action: async () => (await trustHost(r.alias, r.server)) && showHosts(accounts, [r.alias]) };
  }
  return { label: `$(error)  ${r.alias}`, description: `${r.error}${where}`,
    detail: r.before ? t('Last signed in as {0}: a key with a passphrase needs ssh-add first', r.before) : t('Pick to fix it'),
    action: () => fixHost(accounts, r) };
}

/** Offer what can help a host whose test failed: its key, when the server refused it, or the connection's settings. */
async function fixHost(accounts, r) {
  const again = () => showHosts(accounts, [r.alias]);
  const refused = r.server && /permission denied/i.test(r.error);
  const publicKey = refused ? await ssh.publicKeyOf(r.alias) : null;
  const pick = await vscode.window.showQuickPick([
    ...(publicKey ? [
      { label: `$(key)  ${t('Add its key to the ssh-agent')}`, detail: t('For a key with a passphrase: ssh-add asks for it in a terminal'),
        action: async () => (await addToAgent(publicKey.replace(/\.pub$/, ''))) && again() },
      { label: `$(copy)  ${t('Copy its public key and open SSH key settings')}`, detail: t('When {0} doesn\'t have the key yet', r.server.name),
        action: async () => (await copyPublicKey(r.alias), openKeySettings(r.server)) },
    ] : []),
    { label: `$(gear)  ${t('Open SSH config')}`, detail: t('Check its HostName, Port and IdentityFile'), action: openSshConfig },
    { label: `$(refresh)  ${t('Test again')}`, action: again },
    { label: `$(output)  ${t('Show log')}`, action: () => log.show() },
  ], { title: t('SSH host {0}', r.alias), placeHolder: r.error });
  await pick?.action();
}

/** Give a name to the account a host signs in as (servers like Azure DevOps and Bitbucket don't say). */
async function nameHost(accounts, alias, current) {
  const login = await vscode.window.showInputBox({
    title: t('Account behind SSH host {0}', alias), value: current ?? '',
    prompt: t('Your username on that server (or a name for an Azure DevOps account, such as work)'),
    validateInput: v => (core.isLogin(v) ? null : t('Letters, digits, ".", "_" or "-"')),
  });
  if (!login) return;
  await accounts.remember(alias, login);
  await accounts.refresh();
}

async function openSshConfig() {
  try {
    await vscode.window.showTextDocument(vscode.Uri.file(SSH_CONFIG));
  } catch {
    vscode.window.showWarningMessage(t('{0} doesn\'t exist yet', SSH_CONFIG));
  }
}

module.exports = { showHosts, nameHost, openSshConfig };
