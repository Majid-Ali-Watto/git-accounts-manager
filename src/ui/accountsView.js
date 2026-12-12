'use strict';
// The "Git Accounts" view in Source Control: accounts grouped by server, with their SSH host and commit email.
// Nodes carry {account, alias, server}; the view's inline and context menu commands receive them.

const vscode = require('vscode');
const core = require('../core');
const { md } = require('./statusBar');

class AccountsView {
  constructor(accounts) {
    this.accounts = accounts;
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
    accounts.onDidChange(() => this.emitter.fire());
  }

  getTreeItem(node) {
    return node.item;
  }

  getChildren(node) {
    return node ? node.children ?? [] : this.serverNodes();
  }

  /** One node per server with an account, or with an SSH host from the ssh config that doesn't sign in yet. */
  serverNodes() {
    const { accounts } = this;
    const groups = new Map();
    const group = server => {
      const key = server.host.toLowerCase();
      if (!groups.has(key)) groups.set(key, { server, children: [] });
      return groups.get(key);
    };
    for (const account of accounts.knownAccounts()) {
      const server = accounts.serverOf(account);
      if (server) group(server).children.push(this.accountNode(account, server));
    }
    for (const e of Object.values(accounts.endpoints)) {
      if (e.explicit && !e.login && e.ok !== undefined) group(e.server).children.push(this.hostNode(e));
    }
    return [...groups.values()].map(({ server, children }) => {
      const item = new vscode.TreeItem(server.selfHosted ? server.host : server.name, vscode.TreeItemCollapsibleState.Expanded);
      item.iconPath = new vscode.ThemeIcon(server.icon);
      item.description = server.selfHosted ? server.name : server.host;
      item.contextValue = 'server';
      return { item, server, children };
    });
  }

  accountNode(account, server) {
    const { accounts } = this;
    const alias = accounts.aliasFor(account);
    const identity = core.identityOf(accounts.identities, account);
    const current = core.sameAccount(accounts.state?.want, account);
    const item = new vscode.TreeItem(account.login, vscode.TreeItemCollapsibleState.None);
    item.id = `account:${core.accountKey(account)}`;
    item.description = [current && 'this repo', alias, identity?.email].filter(Boolean).join(' · ');
    item.iconPath = new vscode.ThemeIcon(current ? 'pass-filled' : 'account');
    item.contextValue = ['account', alias && 'ssh', core.same(account.host, 'github.com') && 'github'].filter(Boolean).join(' ');
    const tip = new vscode.MarkdownString();
    tip.appendMarkdown(`**${md(account.login)}** on ${md(server.name)} (${md(server.host)})\n\n`);
    tip.appendMarkdown(alias ? `SSH host: ${md(alias)}\n\n` : 'No SSH host yet: pushes over HTTPS\n\n');
    tip.appendMarkdown(identity ? `Commits as ${md(`${identity.name} <${identity.email}>`)}` : 'No commit name and email saved');
    item.tooltip = tip;
    return { item, account, alias, server };
  }

  /** An SSH host from the ssh config that fails, or signs in to an account that has no name yet. */
  hostNode(e) {
    const item = new vscode.TreeItem(e.alias, vscode.TreeItemCollapsibleState.None);
    item.id = `host:${e.alias.toLowerCase()}`;
    item.description = e.ok ? 'signs in · name the account' : 'doesn\'t sign in';
    item.iconPath = new vscode.ThemeIcon(e.ok ? 'question' : 'error');
    item.contextValue = `host ${e.ok ? 'unnamed' : 'failed'}`;
    item.tooltip = e.ok ? `${e.server.name} doesn't say which account this key belongs to` : 'Run "Test SSH hosts" to see why';
    return { item, alias: e.alias, server: e.server };
  }
}

module.exports = { AccountsView };
