'use strict';
// The commands, apart from the ones that only drive a view (extension.js). In the views, an account's commands get its
// node ({account, alias, server}) and a repo's get {root}; from the Command Palette they get nothing.

const vscode = require('vscode');
const { t } = require('./core');
const { SETTINGS } = require('./constants');
const { log } = require('./log');
const { addAccount } = require('./setup');
const { applyAccount } = require('./actions/apply');
const { signInCli } = require('./actions/cliSignIn');
const { cloneAs } = require('./actions/clone');
const { fixCommits } = require('./actions/commits');
const { folderRules } = require('./actions/folderRules');
const { pickGh } = require('./actions/ghAccount');
const { toggleGuard } = require('./actions/guard');
const { editIdentity } = require('./actions/identity');
const { manageKey } = require('./actions/keyCare');
const { setProject } = require('./actions/project');
const { pushAs } = require('./actions/remote');
const { removeAccount } = require('./actions/removeAccount');
const { setSigning } = require('./actions/signing');
const { showHosts, nameHost } = require('./actions/sshHosts');
const { copyPublicKey, openKeySettings } = require('./actions/sshKeys');
const { exportAccounts, importAccounts } = require('./actions/transfer');

function registerCommands(accounts, command, reposChanged) {
  const warn = text => vscode.window.showWarningMessage(text);
  /** For the open repo, or for the one of a node in the Workspace Repos view. */
  const inRepo = run => async node => {
    if (node?.root) {
      await run(await accounts.forRepo(node.root), node);
      return void reposChanged();
    }
    await accounts.update();
    return accounts.repo ? run(accounts, node) : warn(t('Open a folder in a git repo, or a file in one of its repos, first'));
  };
  const all = {
    addAccount: () => addAccount(accounts),
    testHosts: () => showHosts(accounts),
    switchGh: () => accounts.readGh(true).then(() => pickGh(accounts)),
    cloneAs: node => cloneAs(accounts, node?.account),
    setProject: inRepo(scope => setProject(scope)),
    pushAs: inRepo(scope => (scope.state.server ? pushAs(scope) : warn(t('This repo isn\'t on a known git host')))),
    fixRepo: inRepo(scope => (scope.state.want ? applyAccount(scope, scope.state.want) : setProject(scope))),
    guard: inRepo(scope => toggleGuard(scope)),
    fixCommits: inRepo(scope => fixCommits(scope)),
    setSigning: node => setSigning(accounts, node?.account),
    folderRules: () => folderRules(accounts),
    manageKey: node => manageKey(accounts, node?.account),
    signInCli: node => signInCli(accounts, node?.account),
    exportAccounts: () => exportAccounts(accounts),
    importAccounts: () => importAccounts(accounts),
    removeAccount: node => removeAccount(accounts, node?.account),
    showLog: () => log.show(),
    useForRepo: inRepo((scope, node) => setProject(scope, node.account)),
    editIdentity: node => editIdentity(accounts, node.account),
    copyPublicKey: node => copyPublicKey(node.alias),
    openKeySettings: node => openKeySettings(node.server),
    testHost: node => showHosts(accounts, [node.alias]),
    nameHost: node => nameHost(accounts, node.alias),
    openRepo: node => vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(node.root), { forceNewWindow: true }),
    walkthrough: () => vscode.commands.executeCommand('workbench.action.openWalkthrough', `majid-ali-watto.git-accounts-manager#${SETTINGS}`),
  };
  return Object.entries(all).map(([name, run]) => command(name, run));
}

module.exports = { registerCommands };
