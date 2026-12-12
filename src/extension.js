'use strict';
// Entry point: registers the commands and the views (sidebar and Source Control), and refreshes when the editor, folders, focus,
// settings, git config, the project file or the ssh config change. Everything runs through git, gh and ssh.

const vscode = require('vscode');
const { Accounts } = require('./accounts');
const core = require('./core');
const { SETTINGS, SSH_DIR } = require('./constants');
const { migrateSettings } = require('./migrate');
const { showMenu } = require('./ui/menu');
const { AccountsView } = require('./ui/accountsView');
const { RepoView } = require('./ui/repoView');
const { addAccount } = require('./setup');
const { pickGh } = require('./actions/ghAccount');
const { pushAs } = require('./actions/remote');
const { setProject } = require('./actions/project');
const { editIdentity } = require('./actions/identity');
const { cloneAs } = require('./actions/clone');
const { showHosts, nameHost } = require('./actions/sshHosts');
const { copyPublicKey, openKeySettings } = require('./actions/sshKeys');

async function activate(context) {
  await migrateSettings(context).catch(error => console.error(SETTINGS, error));
  const accounts = new Accounts(context);
  const refresh = opts => accounts.refresh(opts).catch(error => console.error(SETTINGS, error));
  const command = (name, run) => vscode.commands.registerCommand(`${SETTINGS}.${name}`, run);
  const inRepo = run => () => accounts.refresh().then(() => (accounts.repo
    ? run() : vscode.window.showWarningMessage('Open a folder in a git repo first')));

  const repoView = new RepoView(accounts);
  const tree = (id, treeDataProvider) => vscode.window.createTreeView(`${SETTINGS}.${id}`, { treeDataProvider });

  context.subscriptions.push(
    accounts.item,
    // the extension's own sidebar (This Repo, Accounts), and the same accounts in Source Control
    tree('repo', repoView),
    tree('accounts', new AccountsView(accounts)),
    tree('scmAccounts', new AccountsView(accounts)),
    command('runRow', id => repoView.run(id)),
    command('menu', () => showMenu(accounts)),
    command('addAccount', () => addAccount(accounts)),
    command('refresh', () => refresh({ gh: true })),
    command('testHosts', () => showHosts(accounts)),
    command('switchGh', () => accounts.readGh(true).then(() => pickGh(accounts))),
    command('cloneAs', node => cloneAs(accounts, node?.account)),
    command('setProject', inRepo(() => setProject(accounts))),
    command('pushAs', inRepo(() => (accounts.state?.server
      ? pushAs(accounts) : vscode.window.showWarningMessage('origin isn\'t on a git host this extension knows')))),
    // the accounts view's item commands: node is {account, alias, server}
    command('useForRepo', node => inRepo(() => setProject(accounts, node.account))()),
    command('editIdentity', node => editIdentity(accounts, node.account)),
    command('copyPublicKey', node => copyPublicKey(node.alias)),
    command('openKeySettings', node => openKeySettings(node.server)),
    command('testHost', node => showHosts(accounts, [node.alias])),
    command('nameHost', node => nameHost(accounts, node.alias)),
    vscode.window.onDidChangeActiveTextEditor(() => refresh()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => refresh()),
    vscode.window.onDidChangeWindowState(s => s.focused && refresh({ gh: true })),
    vscode.workspace.onDidChangeConfiguration(e => e.affectsConfiguration(SETTINGS) && refresh()),
  );

  // git config, remotes and the ssh config change outside VS Code too (a terminal, another tool)
  const globs = ['**/.git/config', ...[core.PROJECT_FILE, ...core.LEGACY_PROJECT_FILES].map(f => `**/${f}`),
    new vscode.RelativePattern(vscode.Uri.file(SSH_DIR), '{config,config.d/**}')];
  for (const glob of globs) {
    const watcher = vscode.workspace.createFileSystemWatcher(glob);
    for (const on of ['onDidChange', 'onDidCreate', 'onDidDelete']) watcher[on](() => refresh());
    context.subscriptions.push(watcher);
  }
  refresh({ gh: true });
}

function deactivate() {}

module.exports = { activate, deactivate };
