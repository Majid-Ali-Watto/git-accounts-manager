'use strict';
// The status bar item: the account the repo pushes as, amber with a tooltip of problems when something disagrees.

const vscode = require('vscode');
const path = require('path');
const { t } = require('../core');

/** A status bar item that opens the menu. */
function create(command) {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  item.command = command;
  item.name = 'Git Accounts Manager';
  return item;
}

/** Show the accounts' current state in the item. */
function render(item, accounts) {
  const { state: s, repo, gh } = accounts;
  const tip = new vscode.MarkdownString('', true);
  tip.supportThemeIcons = true;
  const problems = (s?.problems ?? []).map(md);
  const warning = problems.length ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
  const icon = warning ? 'warning' : s?.server?.icon ?? 'account';
  item.backgroundColor = warning;

  const nobody = accounts.knownAccounts().length === 0 && !s?.want;
  const text = nobody ? (gh.loaded ? t('Set up Git accounts') : t('Git accounts')) : s?.want ? accounts.label(s.want) : gh.active['github.com'] ?? t('Git accounts');
  item.text = `$(${nobody ? (gh.loaded ? 'account' : 'loading~spin') : icon}) ${text}`;

  if (!repo) tip.appendMarkdown(t('No git repo open'));
  else if (!s.server) tip.appendMarkdown(repo.remote ? t('{0} isn\'t on a git host this extension knows', md(repo.remoteName)) : t('This repo has no remote'));
  else {
    const who = s.account ? `**${md(accounts.label(s.account))}**` : t('an unknown account');
    tip.appendMarkdown(`${t('{0} on {1} pushes as {2} over {3}', `**${md(s.slug ?? s.remote.path)}**`, md(s.server.name), who, md(s.via))}\n\n`);
    tip.appendMarkdown(t('Commits: {0}', md(`${repo.name || t('no name')} <${repo.email || t('no email')}>`)));
  }
  const project = repo?.project;
  if (project?.account) {
    const from = project.folder ? t('folder rule {0}', project.folder) : path.basename(project.file);
    tip.appendMarkdown(`\n\n${t('Project account: {0} ({1})', `**${md(s?.want ? accounts.label(s.want) : project.account)}**`, md(from))}`);
  }
  const active = Object.entries(gh.active).map(([host, login]) => `**${md(accounts.label({ host, login }))}**`).join(', ');
  tip.appendMarkdown(`\n\n${!gh.loaded ? t('Checking gh…') : gh.error ? `gh: ${md(gh.error)}` : t('gh signed in as {0}', active || t('nobody'))}`);
  if (s?.commits.length) tip.appendMarkdown(`\n\n$(git-commit) ${t('Unpushed commits with another email: {0}', s.commits.length)}`);
  if (warning) tip.appendMarkdown(`\n\n---\n\n$(warning) ${problems.join('\n\n$(warning) ')}`);
  tip.appendMarkdown(`\n\n${t('Click for account actions')}`);
  item.tooltip = tip;
  const count = problems.length === 1 ? t('1 thing needs attention') : problems.length ? t('{0} things need attention', problems.length) : '';
  item.accessibilityInformation = { label: [t('Git account: {0}', text), count].filter(Boolean).join(', ') };
  item.show();
}

/** Text from git, gh or a repo's files, escaped so the Markdown tooltip shows it as typed (no links, no icons). */
function md(text) {
  return String(text).replace(/[\\`*_{}[\]()#+\-.!|<>~$]/g, '\\$&');
}

module.exports = { create, render, md };
