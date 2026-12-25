'use strict';
// Exporting the accounts' settings to a file, and importing them on another computer.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../core');
const { SETTINGS } = require('../constants');

const { t } = core;
const FILTERS = { JSON: ['json'] };

async function exportAccounts(accounts) {
  const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(os.homedir(), 'git-accounts.json')), filters: FILTERS });
  if (!target) return;
  fs.writeFileSync(target.fsPath, core.exportText({
    accounts: accounts.knownAccounts(), identities: accounts.identities, ownerAccounts: accounts.owners,
    selfHostedServers: accounts.settings.get('selfHostedServers', {}), folderAccounts: accounts.settings.get('folderAccounts', {}),
  }));
  vscode.window.showInformationMessage(t('Exported to {0}. It has names and email addresses, but no keys, tokens or passwords.', target.fsPath));
}

async function importAccounts(accounts) {
  const file = (await vscode.window.showOpenDialog({ canSelectMany: false, filters: FILTERS, openLabel: t('Import') }))?.[0]?.fsPath;
  if (!file) return;
  const data = core.parseImport(fs.readFileSync(file, 'utf8'));
  const { settings } = accounts;
  const added = {
    identities: core.newEntries(accounts.identities, data.identities, core.sameAccountKey),
    selfHostedServers: core.newEntries(settings.get('selfHostedServers', {}), data.selfHostedServers, core.same),
    folderAccounts: core.newEntries(settings.get('folderAccounts', {}), data.folderAccounts),
  };
  const owners = core.newEntries(accounts.owners, data.ownerAccounts, core.same);
  const lines = [
    ...Object.entries(added.identities).map(([key, i]) => `${key}: ${core.identityText(i)}`),
    ...Object.entries(added.selfHostedServers).map(([host, kind]) => `${host}: ${kind}`),
    ...Object.entries(added.folderAccounts).map(([folder, rule]) => `${folder}: ${typeof rule === 'string' ? rule : rule.account}`),
  ];
  if (lines.length || Object.keys(owners).length) {
    const yes = t('Import');
    const answer = await vscode.window.showInformationMessage(t('Import these settings?'), {
      modal: true, detail: `${lines.join('\n')}\n\n${t('What you have already stays as it is.')}`,
    }, yes);
    if (answer !== yes) return;
    const config = vscode.workspace.getConfiguration(SETTINGS);
    for (const [name, entries] of Object.entries(added)) {
      if (Object.keys(entries).length) await config.update(name, { ...settings.get(name, {}), ...entries }, vscode.ConfigurationTarget.Global);
    }
    await accounts.setOwners({ ...accounts.owners, ...owners });
    await accounts.refresh();
  }
  const missing = data.accounts.filter(a => !accounts.knownAccounts().some(b => core.sameAccount(a, b))).map(a => accounts.label(a));
  if (!missing.length) return void vscode.window.showInformationMessage(t('Everything in that file is set up here.'));
  const add = t('Add an account');
  const answer = await vscode.window.showInformationMessage(
    t('Imported. Keys and sign-ins don\'t travel, so these accounts still need setting up here: {0}', missing.join(', ')), add);
  if (answer === add) await vscode.commands.executeCommand(`${SETTINGS}.addAccount`);
}

module.exports = { exportAccounts, importAccounts };
