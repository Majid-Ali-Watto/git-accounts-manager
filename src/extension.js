'use strict';
// Entry point: registers the commands and the views (sidebar and Source Control), and refreshes when the editor's repo,
// folders, focus, settings, git config, commits, the project file, ssh or gh change. Everything runs through git, gh and ssh.

const vscode = require('vscode');
const core = require('./core');
core.setTranslator((text, ...values) => vscode.l10n.t(text, ...values)); // before anything asks for text

const { Accounts } = require('./accounts');
const gh = require('./lib/gh');
const { followInTerminals } = require('./followProject');
const { syncIncludes } = require('./includesSync');
const { SETTINGS, SSH_DIR } = require('./constants');
const { log, reportErrors } = require('./log');
const { showMenu } = require('./ui/menu');
const { AccountsView } = require('./ui/accountsView');
const { RepoView } = require('./ui/repoView');
const { ReposView, fixAllRepos } = require('./ui/reposView');
const { registerCommands } = require('./commands');
const { offerSuggestion } = require('./actions/suggest');

async function activate(context) {
  const accounts = new Accounts(context);
  const logged = promise => promise.catch(error => log.error(error));
  const refresh = opts => logged(accounts.refresh(opts));
  const repoView = new RepoView(accounts);
  const reposView = new ReposView(accounts);
  const tree = (id, treeDataProvider) => vscode.window.createTreeView(`${SETTINGS}.${id}`, { treeDataProvider });
  const command = (name, run) => vscode.commands.registerCommand(`${SETTINGS}.${name}`, arg => reportErrors(() => run(arg)));
  context.environmentVariableCollection.persistent = false; // it depends on the repo that is open

  let focused = vscode.window.state.focused;
  context.subscriptions.push(
    log,
    accounts.item,
    // the extension's own sidebar (This Repo, Accounts, Workspace Repos), and the accounts in Source Control too
    tree('repo', repoView),
    tree('accounts', new AccountsView(accounts)),
    tree('repos', reposView),
    tree('scmAccounts', new AccountsView(accounts)),
    command('runRow', id => repoView.run(id)),
    command('menu', () => showMenu(accounts)),
    command('refresh', () => (reposView.refresh(), refresh({ gh: true }))),
    command('fixAllRepos', () => fixAllRepos(accounts, reposView)),
    ...registerCommands(accounts, command, () => reposView.refresh()),
    accounts.onDidChange(() => {
      followInTerminals(accounts);
      logged(offerSuggestion(accounts));
    }),
    vscode.window.onDidChangeActiveTextEditor(() => logged(accounts.refreshIfMoved())),
    vscode.workspace.onDidChangeWorkspaceFolders(() => (reposView.refresh(), refresh())),
    vscode.window.onDidChangeWindowState(s => { // also fires when the user goes idle or comes back
      if (s.focused && !focused) refresh();
      focused = s.focused;
    }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (!e.affectsConfiguration(SETTINGS)) return;
      logged(syncIncludes(accounts));
      refresh();
    }),
  );
  watchFiles(context, accounts, () => (reposView.refresh(), refresh()), refresh);
  refresh({ gh: true });
  return context.extensionMode === vscode.ExtensionMode.Test ? { accounts, repoView, reposView } : undefined;
}

/** git config, commits, remotes, ssh and gh change outside VS Code too (a terminal, another tool). */
function watchFiles(context, accounts, refreshRepos, refresh) {
  const watch = (glob, changed) => {
    const watcher = vscode.workspace.createFileSystemWatcher(glob);
    for (const on of ['onDidChange', 'onDidCreate', 'onDidDelete']) watcher[on](changed);
    context.subscriptions.push(watcher);
    return watcher;
  };
  const inFolder = (dir, glob) => new vscode.RelativePattern(vscode.Uri.file(dir), glob);
  watch('**/.git/config', refreshRepos);
  watch(`**/${core.PROJECT_FILE}`, refreshRepos);
  watch('**/.git/logs/HEAD', () => refresh()); // a commit, or another branch, which may push elsewhere
  watch(inFolder(SSH_DIR, '{config,config.d/**,*.pub}'), () => (accounts.sshChanged(), refresh()));
  // every window sees gh change; only the focused one asks GitHub now, the others when they get focus
  watch(inFolder(gh.configDir(), 'hosts.yml'), () => (accounts.ghChanged(), vscode.window.state.focused && refresh()));

  // when the open folder is inside a repo, the repo's own files are above it, where the workspace's watchers don't look
  let root = null;
  let outer = null;
  context.subscriptions.push(accounts.onDidChange(() => {
    const next = accounts.repo?.root ?? null;
    if (next === root) return;
    root = next;
    outer?.dispose();
    outer = root && !vscode.workspace.getWorkspaceFolder(vscode.Uri.file(root))
      ? watch(inFolder(root, `{.git/config,.git/logs/HEAD,${core.PROJECT_FILE}}`), () => refresh()) : null;
  }));
}

function deactivate() {}

module.exports = { activate, deactivate };
