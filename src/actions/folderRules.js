'use strict';
// Folder rules (the folderAccounts setting) without editing JSON, and the same rules for git outside VS Code.

const vscode = require('vscode');
const core = require('../core');
const { linesFor } = require('../lib/includes');
const { SETTINGS } = require('../constants');
const { tilde } = require('../repo');
const { includesOn, setIncludes, gitRules } = require('../includesSync');
const { pickAccount } = require('./identity');

const { t } = core;
const save = rules => vscode.workspace.getConfiguration(SETTINGS).update('folderAccounts', rules, vscode.ConfigurationTarget.Global);

async function folderRules(accounts) {
  const rules = accounts.settings.get('folderAccounts', {}) ?? {};
  const on = includesOn(accounts);
  const describe = (folder, rule) => {
    const project = core.ruleProject(rule, folder);
    return project.error ? `$(error) ${project.error}` : accounts.label({ host: project.host ?? 'github.com', login: project.account });
  };
  const pick = await vscode.window.showQuickPick([
    ...Object.entries(rules).map(([folder, rule]) => ({ label: `$(folder)  ${folder}`, description: describe(folder, rule), action: () => editRule(accounts, folder) })),
    { label: `$(add)  ${t('Add a folder…')}`, detail: t('Every repo in it uses the account you choose, unless it has its own'), action: () => addRule(accounts) },
    { label: `$(terminal)  ${on ? t('Stop using these rules in git itself') : t('Use these rules in git itself too…')}`,
      detail: t('So commits outside VS Code get the right name and email, before a repo is ever opened here'), action: () => toggleIncludes(accounts, !on) },
    { label: `$(json)  ${t('Edit in settings')}`, action: () => vscode.commands.executeCommand('workbench.action.openSettings', `${SETTINGS}.folderAccounts`) },
  ], { title: t('Folder rules'), placeHolder: t('The account for every repo in a folder') });
  await pick?.action();
}

async function addRule(accounts, folder) {
  folder ??= (await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: t('Use this folder') }))?.[0]?.fsPath;
  if (!folder) return;
  const key = tilde(folder);
  const account = await pickAccount(accounts, t('Account for repos in {0}', key));
  if (!account) return;
  await save({ ...accounts.settings.get('folderAccounts', {}), [key]: core.accountKey(account) });
  await accounts.refresh();
  vscode.window.showInformationMessage(t('Repos in {0} use {1}', key, accounts.label(account)));
}

async function editRule(accounts, folder) {
  const pick = await vscode.window.showQuickPick([
    { label: `$(arrow-swap)  ${t('Use another account')}`, action: () => addRule(accounts, folder) },
    { label: `$(trash)  ${t('Remove this rule')}`, action: async () => {
      const { [folder]: _, ...rest } = accounts.settings.get('folderAccounts', {});
      await save(rest);
      await accounts.refresh();
    } },
  ], { title: folder });
  await pick?.action();
}

/** Turn the rules for git itself on, after showing the lines for the global config, or off, which removes them. */
async function toggleIncludes(accounts, on) {
  if (on) {
    const rules = gitRules(accounts);
    if (!rules.length) return void vscode.window.showInformationMessage(t('Add a folder first, with an account that has a commit name or email.'));
    const lines = linesFor(rules.map(r => r.folder)).map(([key, file]) => `${key} = ${tilde(file)}`).join('\n');
    const add = t('Add');
    const answer = await vscode.window.showWarningMessage(t('Add these lines to your global git config?'), {
      modal: true, detail: `${lines}\n\n${t('Each file has the account\'s commit name, email and signing key. They are kept in step with your rules until you turn this off, which removes them.')}`,
    }, add);
    if (answer !== add) return;
  }
  await setIncludes(accounts, on);
  vscode.window.showInformationMessage(on ? t('git uses your folder rules everywhere now') : t('The lines are gone from your global git config'));
}

module.exports = { folderRules };
