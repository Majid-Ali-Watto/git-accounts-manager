'use strict';
// The "Git Accounts" view in Source Control: accounts grouped by server, with their SSH host and commit email.
// Nodes carry {account, alias, server}; the view's inline and context menu commands receive them.

const vscode = require('vscode');
const core = require('../core');
const ssh = require('../lib/ssh');
const { profileDir, isSignedIn, TOOLS } = require('../lib/cliProfiles');
const { describeKey } = require('../actions/keyCare');
const { md } = require('./statusBar');

const { t } = core;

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

  async getChildren(node) {
    if (node) return node.children ?? [];
    await this.accounts.repoLoaded;
    if (this.accounts.knownAccounts().length === 0) await this.accounts.ghLoaded; // before saying there are none
    return this.serverNodes();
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
    const failed = alias && accounts.endpoints[alias.toLowerCase()]?.ok === false;
    const current = core.sameAccount(accounts.state?.want, account);
    const item = new vscode.TreeItem(account.login, vscode.TreeItemCollapsibleState.None);
    item.id = `account:${core.accountKey(account)}`;
    item.description = [current && t('this repo'), alias, failed && t('last test failed'), identity?.email].filter(Boolean).join(' · ');
    item.iconPath = new vscode.ThemeIcon(current ? 'pass-filled' : 'account');
    item.contextValue = ['account', alias && 'ssh', profileDir(server, account) && 'cli'].filter(Boolean).join(' ');
    const tip = new vscode.MarkdownString();
    tip.appendMarkdown(`${t('{0} on {1} ({2})', `**${md(account.login)}**`, md(server.name), md(server.host))}\n\n`);
    tip.appendMarkdown(`${!alias ? t('No SSH host yet: pushes over HTTPS')
      : failed ? t('SSH host: {0} (last test failed: the account is from an earlier one)', md(alias)) : t('SSH host: {0}', md(alias))}\n\n`);
    const who = core.identityText(identity);
    tip.appendMarkdown(who ? t('Commits as {0}', md(who)) : t('No commit name and email saved'));
    if (identity?.signingKey) tip.appendMarkdown(`\n\n${t('Signs commits with {0}', md(identity.signingKey))}`);
    if (isSignedIn(server, account)) tip.appendMarkdown(`\n\n${t('Signed in to {0} for terminals in its repos', TOOLS[server.kind].cmd)}`);
    item.tooltip = tip;
    return { item, account, alias, server };
  }

  /** The key's age and passphrase, read only when an account is pointed at. */
  async resolveTreeItem(item, node) {
    const key = node.account && node.alias && (await ssh.publicKeyOf(node.alias));
    if (key && !node.described) {
      node.described = true;
      item.tooltip.appendMarkdown(`\n\n${t('SSH key: {0}', md(describeKey(await ssh.keyInfo(key))))}`);
    }
    return item;
  }

  /** An SSH host from the ssh config that fails, or signs in to an account that has no name yet. */
  hostNode(e) {
    const item = new vscode.TreeItem(e.alias, vscode.TreeItemCollapsibleState.None);
    item.id = `host:${e.alias.toLowerCase()}`;
    item.description = e.ok ? t('signs in · name the account') : t('doesn\'t sign in');
    item.iconPath = new vscode.ThemeIcon(e.ok ? 'question' : 'error');
    item.contextValue = `host ${e.ok ? 'unnamed' : 'failed'}`;
    item.tooltip = e.ok ? t('{0} doesn\'t say which account this key belongs to', e.server.name) : t('Run "Test SSH hosts" to see why');
    return { item, alias: e.alias, server: e.server };
  }
}

module.exports = { AccountsView };
