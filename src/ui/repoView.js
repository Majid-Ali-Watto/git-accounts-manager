'use strict';
// The "This Repo" view in the extension's own sidebar: the same rows as the menu's "This repo" section (origin,
// commit identity, gh, project account, guard), and the problems to fix. Clicking a row runs its action.

const vscode = require('vscode');
const { t } = require('../core');
const { SETTINGS } = require('../constants');
const { repoRows } = require('./menuRepo');

const ICON = /^\$\(([\w-]+)\)\s*/;
const ICONS = /\$\([\w-]+\)\s*/g;

class RepoView {
  constructor(accounts) {
    this.accounts = accounts;
    this.actions = new Map(); // row id -> action, for the runRow command (tree item commands can't carry functions)
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
    accounts.onDidChange(() => this.emitter.fire());
  }

  /** Run the action of the row a tree item was made from. */
  run(id) {
    return this.actions.get(id)?.();
  }

  getTreeItem(node) {
    return node.item;
  }

  async getChildren(node) {
    if (node) return node.children ?? [];
    await this.accounts.repoLoaded; // the view shows progress until then
    this.actions.clear();
    const nodes = [];
    repoRows(this.accounts, (label, detail, action) => nodes.push(this.rowNode(nodes.length, label, detail, action)));
    const problems = this.accounts.state?.problems ?? [];
    const fix = nodes.find(n => n.icon === 'check-all');
    if (fix && problems.length) {
      fix.item.collapsibleState = vscode.TreeItemCollapsibleState.Expanded;
      fix.item.description = '';
      fix.children = problems.map((problem, i) => {
        const item = new vscode.TreeItem(problem, vscode.TreeItemCollapsibleState.None);
        item.id = `problem:${i}`;
        item.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'));
        item.tooltip = problem;
        return { item };
      });
    }
    return nodes;
  }

  rowNode(index, label, detail, action) {
    const icon = ICON.exec(label)?.[1];
    const text = label.replace(ICON, '');
    const plainDetail = (detail ?? '').replace(ICONS, '');
    const item = new vscode.TreeItem(text, vscode.TreeItemCollapsibleState.None);
    item.id = `row:${icon}:${index}`;
    item.description = plainDetail;
    item.tooltip = `${text}\n${plainDetail}`;
    // a row that needs attention gets the warning or error icon itself: colour alone is easy to miss, or can't be seen
    const warn = /\$\((warning|error)\)/.exec(detail ?? '')?.[1];
    const ok = /\$\(check\)/.test(detail ?? '');
    item.accessibilityInformation = { label: `${warn ? `${warn === 'error' ? t('Error') : t('Warning')}: ` : ''}${text}, ${plainDetail}`, role: 'treeitem' };
    item.iconPath = new vscode.ThemeIcon(warn ?? icon ?? 'circle-outline',
      warn ? new vscode.ThemeColor('problemsWarningIcon.foreground') : ok ? new vscode.ThemeColor('testing.iconPassed') : undefined);
    const id = `${index}`;
    this.actions.set(id, action);
    item.command = { command: `${SETTINGS}.runRow`, title: text, arguments: [id] };
    return { item, icon };
  }
}

module.exports = { RepoView };
