'use strict';
// The "Workspace Repos" view: every repo in the workspace with the account it uses and what disagrees, and fixing them
// together. Reading many repos takes a while, so it is done only while the view is open.

const vscode = require('vscode');
const os = require('os');
const path = require('path');
const core = require('../core');
const { findRepos } = require('../lib/findRepos');
const { applyQuietly } = require('../actions/apply');
const { restore } = require('../actions/undo');
const { reportErrors } = require('../log');

const { t } = core;
const AT_ONCE = 4; // repos read at the same time; each runs a few git commands

class ReposView {
  constructor(accounts) {
    this.accounts = accounts;
    this.loading = null; // promise of [{root, scope (accounts.forRepo)}] once asked for
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
  }

  /** Read the repos again when the view is next shown, or now if it is open. */
  refresh() {
    this.loading = null;
    this.emitter.fire();
  }

  getTreeItem(node) {
    return node.item;
  }

  async getChildren(node) {
    if (node) return node.children;
    return (await this.load()).map(repo => this.repoNode(repo));
  }

  load() {
    this.loading ??= this.read();
    return this.loading;
  }

  async read() {
    const { accounts } = this;
    await accounts.repoLoaded;
    await accounts.ghLoaded; // HTTPS pushes may use gh's account
    const folders = (vscode.workspace.workspaceFolders ?? []).filter(f => f.uri.scheme === 'file').map(f => core.diskPath(f.uri.fsPath));
    const roots = await findRepos(folders);
    const repos = [];
    const worker = async () => {
      for (let i = repos.length; i < roots.length; i = repos.length) {
        repos.push({ root: roots[i] }); // claims the place before the first await
        repos[i].scope = await accounts.forRepo(roots[i]);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    return repos;
  }

  repoNode({ root, scope }) {
    const { state } = scope;
    const { problems, commits, want } = state;
    const issues = [...problems, ...(commits.length ? [t('Unpushed commits with another email: {0}', commits.length)] : [])];
    const item = new vscode.TreeItem(path.basename(root), issues.length ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
    item.id = `repo:${root}`;
    const who = want ? this.accounts.label(want) : state.server ? t('unknown account') : t('no known git host');
    item.description = [who, issues.length && (issues.length === 1 ? t('1 problem') : t('{0} problems', issues.length))].filter(Boolean).join(' · ');
    item.tooltip = root.replace(os.homedir(), '~');
    item.iconPath = issues.length ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'))
      : new vscode.ThemeIcon(want ? 'pass' : 'repo');
    item.contextValue = `repo${want && problems.length ? ' fixable' : ''}`;
    item.accessibilityInformation = { label: `${path.basename(root)}, ${item.description}` };
    const children = issues.map((text, i) => {
      const child = new vscode.TreeItem(text, vscode.TreeItemCollapsibleState.None);
      child.id = `${item.id}:${i}`;
      child.tooltip = text;
      return { item: child, children: [] };
    });
    return { item, children, root };
  }
}

/** Fix every repo that has something to fix, after listing them, with one Undo for all. */
async function fixAllRepos(accounts, view) {
  const fixable = (await view.load()).filter(({ scope }) => scope.state.want && scope.state.problems.length);
  if (!fixable.length) return void vscode.window.showInformationMessage(t('Every repo here already uses its account.'));
  const fix = t('Fix');
  const list = fixable.map(({ root, scope }) => `• ${path.basename(root)} → ${accounts.label(scope.state.want)}`).join('\n');
  const answer = await vscode.window.showWarningMessage(fixable.length === 1 ? t('Fix 1 repo?') : t('Fix {0} repos?', fixable.length), {
    modal: true, detail: `${list}\n\n${t('Their remotes, commit identity and signing change to match the account. gh and commits already made stay as they are.')}`,
  }, fix);
  if (answer !== fix) return;
  const results = [];
  for (const { root, scope } of fixable) results.push({ root, scope, ...(await applyQuietly(scope, scope.state.want, { bulk: true })) });
  await accounts.refresh();
  view.refresh();
  const left = results.filter(r => r.todo.length).map(r => `${path.basename(r.root)}: ${r.todo.join('; ')}`);
  const changed = results.filter(r => r.done.length);
  const undo = t('Undo');
  const text = changed.length === 1 ? t('Changed 1 repo.') : t('Changed {0} repos.', changed.length);
  vscode.window[left.length ? 'showWarningMessage' : 'showInformationMessage'](
    left.length ? `${text} ${t('Still to do: {0}', left.join(' · '))}` : text, ...(changed.length ? [undo] : []))
    .then(button => reportErrors(async () => {
      if (button !== undo) return;
      const failed = [];
      for (const { scope, before } of changed) failed.push(...(await restore(scope, before)).failed);
      await accounts.refresh();
      view.refresh();
      if (failed.length) vscode.window.showErrorMessage(t('Couldn\'t undo everything: {0}', failed.join('; ')));
    }));
}

module.exports = { ReposView, fixAllRepos };
