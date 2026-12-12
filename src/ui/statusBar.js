'use strict';
// The status bar item: the account the repo pushes as, amber with a tooltip of problems when something disagrees.

const vscode = require('vscode');
const path = require('path');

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

  if (accounts.knownAccounts().length === 0 && !s?.want) item.text = '$(account) Set up Git accounts';
  else if (s?.want) item.text = `$(${icon}) ${accounts.label(s.want)}`;
  else item.text = `$(${icon}) ${gh.active ?? 'Git accounts'}`;

  if (!repo) tip.appendMarkdown('No git repo open');
  else if (!s.server) tip.appendMarkdown(repo.remote ? `origin isn't on a git host this extension knows` : 'No remote named origin');
  else {
    const who = s.account ? `**${md(accounts.label(s.account))}**` : 'an unknown account';
    tip.appendMarkdown(`**${md(s.slug ?? s.remote.path)}** on ${md(s.server.name)} pushes as ${who} over ${md(s.via)}\n\n`);
    tip.appendMarkdown(`Commits: ${md(`${repo.name || '(no name)'} <${repo.email || 'no email'}>`)}`);
  }
  const project = repo?.project;
  if (project?.account) {
    const from = project.folder ? `folder rule ${project.folder}` : path.basename(project.file);
    tip.appendMarkdown(`\n\nProject account: **${md(s?.want ? accounts.label(s.want) : project.account)}** (${md(from)})`);
  }
  tip.appendMarkdown(`\n\n${gh.error ? `gh: ${md(gh.error)}` : `gh signed in as **${md(gh.active ?? 'nobody')}**`}`);
  if (warning) tip.appendMarkdown(`\n\n---\n\n$(warning) ${problems.join('\n\n$(warning) ')}`);
  tip.appendMarkdown('\n\nClick for account actions');
  item.tooltip = tip;
  item.show();
}

/** Text from git, gh or a repo's files, escaped so the Markdown tooltip shows it as typed (no links, no icons). */
function md(text) {
  return String(text).replace(/[\\`*_{}[\]()#+\-.!|<>~$]/g, '\\$&');
}

module.exports = { create, render, md };
