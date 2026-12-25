'use strict';
// The account menu: the same sections in every repo, one row per setting with its state on a second line.

const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { t } = require('../core');
const { SSH_CONFIG } = require('../constants');
const { log } = require('../log');
const identity = require('../actions/identity');
const ghAccount = require('../actions/ghAccount');
const sshHosts = require('../actions/sshHosts');
const { cloneAs } = require('../actions/clone');
const { folderRules } = require('../actions/folderRules');
const { manageKey } = require('../actions/keyCare');
const { removeAccount } = require('../actions/removeAccount');
const { setSigning } = require('../actions/signing');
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
  const changes = accounts.onDidChange(fill);
  accounts.refresh({ gh: true }).catch(error => log.error(error));
  const chosen = await new Promise(resolve => {
    picker.onDidAccept(() => resolve(picker.selectedItems[0]?.action));
    picker.onDidTriggerItemButton(e => resolve(e.button.action));
    picker.onDidHide(() => resolve(null));
    picker.show();
  });
  closed = true;
  changes.dispose();
  picker.dispose();
  if (chosen) await chosen();
}

function placeholder(accounts) {
  const { repo, state } = accounts;
  const problems = state?.problems.length ?? 0;
  if (!repo) return t('No git repo open: account actions for this laptop');
  if (problems) return problems === 1 ? t('1 thing needs attention') : t('{0} things need attention', problems);
  if (state?.want) return `✓ ${t('Everything here uses {0}', accounts.label(state.want))}`;
  return state?.server ? t('The account this repo pushes as isn\'t known') : t('This repo isn\'t on a known git host');
}

function menuItems(accounts) {
  const items = [];
  const section = label => items.push({ label, kind: vscode.QuickPickItemKind.Separator });
  const row = (label, detail, action, extra = {}) => items.push({ label, detail, action, ...extra });

  const known = accounts.knownAccounts().length > 0;
  if (!known && accounts.gh.loaded) {
    section(t('Get started'));
    row(`$(rocket)  ${t('Set up your first account')}`, t('GitHub, GitLab, Bitbucket, Azure DevOps or a self-hosted server: a few steps'),
      () => addAccount(accounts));
  }
  section(t('This repo'));
  repoRows(accounts, row);

  section(t('Accounts on this laptop'));
  row(`$(add)  ${t('Add an account…')}`, t('GitHub, GitLab, Bitbucket, Azure DevOps, Codeberg or self-hosted, with an SSH key of its own'),
    () => addAccount(accounts));
  row(`$(repo-clone)  ${t('Clone a repository as…')}`, t('Through the account\'s SSH host, with its commit name and email'),
    () => cloneAs(accounts));
  row(`$(edit)  ${t('Commit name and email for an account…')}`, identitySummary(accounts), () => identity.pickIdentity(accounts));
  row(`$(verified)  ${t('Sign commits as an account…')}`, t('With its SSH key or a GPG key'), () => setSigning(accounts));
  row(`$(folder)  ${t('Folder rules…')}`, t('One account for every repo in a folder'), () => folderRules(accounts));
  if (!accounts.gh.missing) {
    row(`$(arrow-swap)  ${t('Switch gh account…')}`, ghSummary(accounts) || t('No gh account signed in'), () => ghAccount.pickGh(accounts));
  }
  if (known) {
    row(`$(trash)  ${t('Remove an account…')}`, t('Its commit identity, SSH host and gh sign-in on this computer'), () => removeAccount(accounts));
  }

  section('SSH');
  row(`$(plug)  ${t('Test SSH hosts')}`, hostSummary(accounts) || t('Find which account each SSH host signs in as'),
    () => sshHosts.showHosts(accounts));
  row(`$(key)  ${t('SSH key of an account…')}`, t('Its age and passphrase, and replacing it with a new one'), () => manageKey(accounts));
  row(`$(gear)  ${t('Open SSH config')}`, SSH_CONFIG.replace(os.homedir(), '~'), () => sshHosts.openSshConfig());
  return items;
}

function ghSummary(accounts) {
  return accounts.gh.accounts.map(a => {
    const notes = [a.active && t('active'), ghAccount.ghNote(a)].filter(Boolean).join(', ');
    return `${accounts.label(a)}${notes && ` (${notes})`}`;
  }).join('  ·  ');
}

function identitySummary(accounts) {
  const saved = Object.entries(accounts.identities).filter(([, i]) => i?.email || i?.name).map(([key, i]) => `${key}: ${i.email ?? i.name}`);
  return saved.length ? saved.join('  ·  ') : t('Saved per account, used when a repo switches to it');
}

function hostSummary(accounts) {
  return Object.values(accounts.endpoints).filter(e => e.ok !== undefined)
    .map(e => `${e.alias} → ${e.login ? `${e.login}${e.ok ? '' : ` (${t('last test failed')})`}` : e.ok ? '?' : '✗'}`).join('  ·  ');
}

module.exports = { showMenu };
