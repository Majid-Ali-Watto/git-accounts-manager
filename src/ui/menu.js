'use strict';
// The account menu: the same sections in every repo, one row per setting with its state on a second line.

const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { SETTINGS, SSH_CONFIG } = require('../constants');
const identity = require('../actions/identity');
const ghAccount = require('../actions/ghAccount');
const sshHosts = require('../actions/sshHosts');
const { cloneAs } = require('../actions/clone');
const { addAccount } = require('../setup');
const { repoRows } = require('./menuRepo');

/**
 * Show the menu at once from the current state (kept fresh by the extension's own events), re-read gh in the
 * background (`gh auth status` asks GitHub and can take seconds) and update the rows if that changed anything.
 * Runs the chosen row's (or row button's) action.
 */
async function showMenu(accounts) {
  const picker = vscode.window.createQuickPick();
  picker.matchOnDescription = true;
  picker.matchOnDetail = true;
  let shown = '';
  let closed = false;
  const fill = () => {
    if (closed) return;
    const items = menuItems(accounts);
    const key = JSON.stringify([placeholder(accounts), items.map(i => [i.label, i.detail])]);
    if (key === shown) return; // unchanged: leave the rows (and the user's selection) alone
    shown = key;
    picker.title = `Git Accounts Manager${accounts.repo ? ` · ${path.basename(accounts.repo.root)}` : ''}`;
    picker.items = items;
    picker.placeholder = placeholder(accounts);
  };
  fill();
  accounts.refresh({ gh: true }).then(fill, error => console.error(SETTINGS, error));
  const chosen = await new Promise(resolve => {
    picker.onDidAccept(() => resolve(picker.selectedItems[0]?.action));
    picker.onDidTriggerItemButton(e => resolve(e.button.action));
    picker.onDidHide(() => resolve(null));
    picker.show();
  });
  closed = true;
  picker.dispose();
  if (chosen) await chosen();
}

function placeholder(accounts) {
  const { repo, state } = accounts;
  const problems = state?.problems.length ?? 0;
  if (!repo) return 'No git repo open: account actions for this laptop';
  if (problems) return `${problems} ${problems === 1 ? 'thing needs' : 'things need'} attention`;
  return state?.want ? `✓ Everything here uses ${accounts.label(state.want)}` : 'This repo isn\'t on a known git host';
}

function menuItems(accounts) {
  const items = [];
  const section = label => items.push({ label, kind: vscode.QuickPickItemKind.Separator });
  const row = (label, detail, action, extra = {}) => items.push({ label, detail, action, ...extra });

  if (accounts.knownAccounts().length === 0) {
    section('Get started');
    row('$(rocket)  Set up your first account', 'GitHub, GitLab, Bitbucket, Azure DevOps or a self-hosted server: a few steps',
      () => addAccount(accounts));
  }
  section('This repo');
  repoRows(accounts, row);

  section('Accounts on this laptop');
  row('$(add)  Add an account…', 'GitHub, GitLab, Bitbucket, Azure DevOps, Codeberg or self-hosted, with an SSH key of its own',
    () => addAccount(accounts));
  row('$(repo-clone)  Clone a repository as…', 'Through the account\'s SSH host, with its commit name and email',
    () => cloneAs(accounts));
  row('$(edit)  Commit name and email for an account…', identitySummary(accounts), () => identity.pickIdentity(accounts));
  if (!accounts.gh.missing) {
    row('$(arrow-swap)  Switch gh account…', ghSummary(accounts.gh) || 'No gh account signed in', () => ghAccount.pickGh(accounts));
  }

  section('SSH');
  row('$(plug)  Test SSH hosts', hostSummary(accounts) || 'Find which account each SSH host signs in as',
    () => sshHosts.showHosts(accounts));
  row('$(gear)  Open SSH config', SSH_CONFIG.replace(os.homedir(), '~'), () => sshHosts.openSshConfig());
  return items;
}

function ghSummary(gh) {
  return gh.accounts.map(a => `${a.login}${a.active ? ' (active)' : a.ok ? '' : ' (token refused)'}`).join('  ·  ');
}

function identitySummary(accounts) {
  const saved = Object.entries(accounts.identities).map(([key, i]) => `${key}: ${i.email}`);
  return saved.length ? saved.join('  ·  ') : 'Saved per account, used when a repo switches to it';
}

function hostSummary(accounts) {
  return Object.values(accounts.endpoints).filter(e => e.ok !== undefined)
    .map(e => `${e.alias} → ${e.login ?? (e.ok ? '?' : '✗')}`).join('  ·  ');
}

module.exports = { showMenu };
