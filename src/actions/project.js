'use strict';
// The project account: writing .git-account, and making origin, the commit identity and gh all use it.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const core = require('../core');
const gh = require('../lib/gh');
const { run, firstLine } = require('../lib/run');
const { SETTINGS } = require('../constants');
const identity = require('./identity');
const { setRemote } = require('./remote');

/** Write the project file for an account (chosen here when not given), keep it out of commits, and apply it. */
async function setProject(accounts, account) {
  const { repo, state } = accounts;
  const known = accounts.knownAccounts();
  const onServer = state?.server ? known.filter(a => core.same(a.host, state.server.host)) : known;
  if (!account && onServer.length === 0) {
    const where = state?.server ? ` on ${state.server.name}` : '';
    const add = await vscode.window.showInformationMessage(`No account${where} on this laptop yet.`, 'Add an account');
    return void (add && vscode.commands.executeCommand(`${SETTINGS}.addAccount`));
  }
  const current = state?.want;
  const pick = account ? { account } : await vscode.window.showQuickPick(
    onServer.map(a => ({ label: accounts.label(a), description: core.sameAccount(a, current) ? 'current' : '', account: a })),
    { placeHolder: `Account for ${path.basename(repo.root)}` });
  if (!pick) return;
  const file = repo.project?.file && path.basename(repo.project.file) === core.PROJECT_FILE
    ? repo.project.file : path.join(repo.root, core.PROJECT_FILE);
  const old = repo.project?.account && !repo.project.folder ? repo.project : {};
  fs.writeFileSync(file, core.projectText(pick.account, old));
  await excludeProjectFile(repo.root);
  await accounts.refresh();
  await applyAccount(accounts, pick.account);
}

/** Logins are personal, so the file stays out of commits unless the repo already tracks or ignores it. */
async function excludeProjectFile(root) {
  const tracked = await run('git', ['ls-files', '--error-unmatch', core.PROJECT_FILE], root);
  const ignored = await run('git', ['check-ignore', '-q', core.PROJECT_FILE], root);
  if (tracked.ok || ignored.ok) return;
  const exclude = await run('git', ['rev-parse', '--git-path', 'info/exclude'], root);
  if (!exclude.ok) return;
  const target = path.resolve(root, exclude.out.trim());
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const text = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  fs.writeFileSync(target, `${text}${text && !text.endsWith('\n') ? '\n' : ''}/${core.PROJECT_FILE}\n`);
}

/** Make origin, the commit identity and (on GitHub) gh all use one account, then say what was done and what is left. */
async function applyAccount(accounts, account) {
  const done = [];
  const todo = [];
  const { state } = accounts;
  const label = accounts.label(account);
  if (state?.server && !core.same(state.server.host, account.host)) {
    todo.push(`origin is on ${state.server.host}, not ${account.host}`);
  } else if (state?.server && !core.sameAccount(state.account, account)) {
    const alias = accounts.aliasFor(account);
    if (!alias) todo.push(`no SSH host signs in as ${label} (add the account, or run "Test SSH hosts")`);
    else if (await setRemote(accounts, alias)) done.push(`origin uses ${alias}`);
  }
  if (!accounts.identityFor(account)) await identity.editIdentity(accounts, account, { apply: false });
  const wanted = accounts.identityFor(account);
  const repo = accounts.repo;
  if (wanted && (!core.same(repo.email, wanted.email) || (wanted.name && repo.name !== wanted.name))) {
    if (await identity.writeIdentity(repo.root, wanted)) done.push(`commits by ${wanted.name} <${wanted.email}>`);
  }
  if (core.same(account.host, 'github.com')) await switchGhFor(accounts, account.login, done, todo);
  await accounts.refresh({ gh: true });
  const name = path.basename(repo.root);
  if (todo.length) vscode.window.showWarningMessage(`${name} uses ${label}. Still to do: ${todo.join('; ')}`);
  else vscode.window.showInformationMessage(`${name} uses ${label}${done.length ? `: ${done.join(', ')}` : ''}`);
}

async function switchGhFor(accounts, login, done, todo) {
  if (process.env.GH_TOKEN) return void todo.push('GH_TOKEN is set, so gh ignores account switches');
  if (core.same(accounts.gh.active, login)) return;
  if (!accounts.gh.accounts.some(a => a.ok && core.same(a.login, login))) return void todo.push(`gh isn't signed in as ${login}`);
  const r = await gh.switchTo(login);
  if (r.ok) done.push(`gh signed in as ${login}`);
  else todo.push(`gh auth switch: ${firstLine(r.err)}`);
}

async function removeProject(accounts) {
  const project = accounts.repo.project;
  if (project?.folder) return void vscode.commands.executeCommand('workbench.action.openSettings', `${SETTINGS}.folderAccounts`);
  const name = path.basename(project.file);
  const yes = await vscode.window.showWarningMessage(
    `Delete ${name}? origin and the commit identity stay as they are.`, { modal: true }, 'Delete');
  if (!yes) return;
  fs.rmSync(project.file, { force: true });
  await accounts.refresh();
}

async function openProjectFile(accounts) {
  const project = accounts.repo.project;
  if (project?.folder) return void vscode.commands.executeCommand('workbench.action.openSettings', `${SETTINGS}.folderAccounts`);
  await vscode.window.showTextDocument(vscode.Uri.file(project.file));
}

module.exports = { setProject, applyAccount, excludeProjectFile, removeProject, openProjectFile };
