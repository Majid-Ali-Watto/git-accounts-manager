'use strict';
// Cloning a repository as an account: through its SSH host, with its commit identity and project file set.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../core');
const { SETTINGS } = require('../constants');
const { inTerminal } = require('../ui/terminal');
const { writeIdentity } = require('./identity');
const { excludeProjectFile } = require('./project');

async function cloneAs(accounts, account) {
  await accounts.refresh();
  const usable = accounts.knownAccounts().filter(a => accounts.aliasFor(a));
  if (!account && usable.length === 0) {
    const add = await vscode.window.showWarningMessage('No account has an SSH host yet.', 'Add an account');
    return void (add && vscode.commands.executeCommand(`${SETTINGS}.addAccount`));
  }
  account ??= (await vscode.window.showQuickPick(usable.map(a => ({ label: accounts.label(a), account: a })),
    { title: 'Clone a repository as' }))?.account;
  if (!account) return;
  const server = accounts.serverOf(account);
  const alias = accounts.aliasFor(account);
  if (!server || !alias) return void vscode.window.showWarningMessage(`No SSH host signs in as ${accounts.label(account)}`);

  const input = await vscode.window.showInputBox({
    title: `Clone as ${accounts.label(account)}`,
    prompt: `A clone URL, or the repo's path on ${server.name}`,
    placeHolder: server.kind === 'azure' ? 'org/project/repo' : 'owner/repo',
    validateInput: v => readSlug(v, server, accounts.selfHosted).error,
  });
  if (!input) return;
  const { slug } = readSlug(input, server, accounts.selfHosted);
  const parent = (await vscode.window.showOpenDialog({
    canSelectFolders: true, canSelectFiles: false, openLabel: 'Clone here', defaultUri: vscode.Uri.file(os.homedir()),
  }))?.[0]?.fsPath;
  if (!parent) return;
  const dest = path.join(parent, folderName(slug));
  if (fs.existsSync(dest)) return void vscode.window.showErrorMessage(`${dest} already exists`);

  const url = core.sshRemote(server, alias, slug);
  const cloned = await inTerminal(`Clone ${path.basename(dest)}`, 'git', ['clone', url, dest],
    async terminal => terminal.exitStatus?.code === 0);
  if (!cloned) return void vscode.window.showWarningMessage(`git clone ${url} didn't finish: see the terminal`);

  const identity = core.identityFor(accounts.identities, account, null);
  if (identity) await writeIdentity(dest, identity);
  fs.writeFileSync(path.join(dest, core.PROJECT_FILE), core.projectText(account));
  await excludeProjectFile(dest);
  const open = await vscode.window.showInformationMessage(`Cloned ${slug} as ${accounts.label(account)}`, 'Open', 'Open in New Window');
  if (open) await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dest), { forceNewWindow: open !== 'Open' });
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
  if (!value) return { error: 'A URL or a path' };
  const remote = core.parseRemote(value);
  if (remote && (remote.protocol === 'https' || value.includes('@') || value.includes('://'))) {
    const urlServer = core.serverFor(remote.host, selfHosted);
    if (urlServer && !core.same(urlServer.host, server.host)) return { error: `That URL is on ${urlServer.host}, not ${server.host}` };
    const slug = core.repoSlug(urlServer ?? server, remote);
    return slug ? { slug } : { error: `Can't read the repo's path from that URL` };
  }
  const parts = value.replace(/\.git$/, '').split('/');
  const wanted = server.kind === 'azure' ? 3 : 2;
  if (parts.length < wanted || (server.kind === 'azure' && parts.length !== 3)) return { error: `A path like ${server.kind === 'azure' ? 'org/project/repo' : 'owner/repo'}` };
  if (parts.some(p => !/^[A-Za-z0-9._%~-]+$/.test(p) || p === '.' || p === '..')) return { error: 'Letters, digits, ".", "_", "-" and "/" only' };
  return { slug: parts.join('/') };
}

module.exports = { cloneAs };
