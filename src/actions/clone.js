'use strict';
// Cloning a repository as an account: through its SSH host, with its commit identity and project file set.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../core');
const { SETTINGS } = require('../constants');
const { writeProjectFile } = require('../lib/projectFile');
const { inTerminal } = require('../ui/terminal');
const { writeConfig } = require('./gitConfig');
const { writeIdentity } = require('./identity');
const { excludeProjectFile } = require('./project');

const { t } = core;

async function cloneAs(accounts, account) {
  await accounts.update();
  const usable = accounts.knownAccounts().filter(a => accounts.aliasFor(a));
  if (!account && usable.length === 0) {
    const add = await vscode.window.showWarningMessage(t('No account has an SSH host yet.'), t('Add an account'));
    return void (add && vscode.commands.executeCommand(`${SETTINGS}.addAccount`));
  }
  account ??= (await vscode.window.showQuickPick(usable.map(a => ({ label: accounts.label(a), account: a })),
    { title: t('Clone a repository as') }))?.account;
  if (!account) return;
  const server = accounts.serverOf(account);
  const alias = accounts.aliasFor(account);
  if (!server || !alias) return void vscode.window.showWarningMessage(t('No SSH host signs in as {0}', accounts.label(account)));

  const input = await vscode.window.showInputBox({
    title: t('Clone as {0}', accounts.label(account)),
    prompt: t('A clone URL, or the repo\'s path on {0}', server.name),
    placeHolder: server.kind === 'azure' ? 'org/project/repo' : 'owner/repo',
    validateInput: v => readSlug(v, server, accounts.selfHosted).error,
  });
  if (!input) return;
  const { slug } = readSlug(input, server, accounts.selfHosted);
  const parent = (await vscode.window.showOpenDialog({
    canSelectFolders: true, canSelectFiles: false, openLabel: t('Clone here'), defaultUri: vscode.Uri.file(os.homedir()),
  }))?.[0]?.fsPath;
  if (!parent) return;
  const dest = path.join(parent, folderName(slug));
  if (fs.existsSync(dest)) return void vscode.window.showErrorMessage(t('{0} already exists', dest));

  const url = core.sshRemote(server, alias, slug);
  const cloned = await inTerminal(t('Clone {0}', path.basename(dest)), 'git', ['clone', url, dest],
    async terminal => terminal.exitStatus?.code === 0);
  if (!cloned) return void vscode.window.showWarningMessage(t('git clone {0} didn\'t finish: see the terminal', url));

  const identity = core.identityFor(accounts.identities, account, null);
  if (identity) await writeIdentity(dest, identity);
  if (identity?.signingKey) await writeConfig(dest, core.signingConfig(identity.signingKey));
  try {
    writeProjectFile(dest, core.projectText(account));
    await excludeProjectFile(dest);
  } catch (error) { // the repo may bring a link by that name; the clone itself is fine
    vscode.window.showWarningMessage(t('The clone isn\'t pinned to {0}: {1}', accounts.label(account), error.message));
  }
  const here = t('Open');
  const open = await vscode.window.showInformationMessage(t('Cloned {0} as {1}', slug, accounts.label(account)), here, t('Open in New Window'));
  if (open) await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dest), { forceNewWindow: open !== here });
}

/** The folder git clone makes for a slug: its last part, decoded (%20 is a space) unless that would leave the folder. */
function folderName(slug) {
  const last = slug.split('/').pop();
  try {
    const decoded = decodeURIComponent(last);
    return /[\\/]/.test(decoded) || decoded === '.' || decoded === '..' ? last : decoded;
  } catch {
    return last;
  }
}

/** A repo slug from a URL or a path typed by the user, as {slug} or {error} (for the input box). */
function readSlug(text, server, selfHosted) {
  const value = text.trim();
  if (!value) return { error: t('A URL or a path') };
  const remote = core.parseRemote(value);
  if (remote && (remote.protocol === 'https' || value.includes('@') || value.includes('://'))) {
    const urlServer = core.serverFor(remote.host, selfHosted);
    if (urlServer && !core.same(urlServer.host, server.host)) return { error: t('That URL is on {0}, not {1}', urlServer.host, server.host) };
    const slug = core.repoSlug(urlServer ?? server, remote);
    return slug ? { slug } : { error: t('Can\'t read the repo\'s path from that URL') };
  }
  const parts = value.replace(/\.git$/, '').split('/');
  const wanted = server.kind === 'azure' ? 3 : 2;
  if (parts.length < wanted || (server.kind === 'azure' && parts.length !== 3)) return { error: t('A path like {0}', server.kind === 'azure' ? 'org/project/repo' : 'owner/repo') };
  if (parts.some(p => !/^[A-Za-z0-9._%~-]+$/.test(p) || p === '.' || p === '..')) return { error: t('Letters, digits, ".", "_", "-" and "/" only') };
  return { slug: parts.join('/') };
}

module.exports = { cloneAs };
