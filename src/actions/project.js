'use strict';
// The project account: writing and removing .git-account.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const core = require('../core');
const { run } = require('../lib/run');
const { writeProjectFile } = require('../lib/projectFile');
const { SETTINGS } = require('../constants');
const { applyAccount, openProjectFile } = require('./apply');
const { snapshot } = require('./undo');

const { t } = core;

/** Write the project file for an account (chosen here when not given), keep it out of commits, and apply it. */
async function setProject(accounts, account) {
  const { repo, state } = accounts;
  account ??= await pickForRepo(accounts);
  if (!account) return;
  const before = await snapshot(accounts);
  const old = repo.project?.account && !repo.project.folder ? repo.project : {};
  writeProjectFile(repo.root, core.projectText(account, old));
  await excludeProjectFile(repo.root);
  if (state?.slug && core.same(state.server.host, account.host)) {
    await accounts.setOwners({ ...accounts.owners, [core.ownerKey(state.server, state.slug)]: core.accountKey(account) });
  }
  await accounts.update();
  if (accounts.repo?.root === repo.root) await applyAccount(accounts, account, before); // else another repo was opened
}

/** Pick an account on the open repo's server, with the likely one for its owner first. */
async function pickForRepo(accounts) {
  const { repo, state } = accounts;
  const known = accounts.knownAccounts();
  const onServer = state?.server ? known.filter(a => core.same(a.host, state.server.host)) : known;
  if (onServer.length === 0) {
    const add = t('Add an account');
    const answer = await vscode.window.showInformationMessage(
      state?.server ? t('No account on {0} on this laptop yet.', state.server.name) : t('No account on this laptop yet.'), add);
    return void (answer && vscode.commands.executeCommand(`${SETTINGS}.addAccount`));
  }
  const suggested = core.suggestAccount(state ?? {}, onServer, accounts.owners);
  const note = a => [core.sameAccount(a, state?.want) && t('current'),
    core.sameAccount(a, suggested?.account) && t('suggested for {0}', suggested.owner)].filter(Boolean).join(' · ');
  const pick = await vscode.window.showQuickPick(
    onServer.map(a => ({ label: accounts.label(a), description: note(a), account: a }))
      .sort((a, b) => core.sameAccount(b.account, suggested?.account) - core.sameAccount(a.account, suggested?.account)),
    { placeHolder: t('Account for {0}', path.basename(repo.root)) });
  return pick?.account;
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

async function removeProject(accounts) {
  const { project } = accounts.repo;
  if (project?.folder) return void (await openProjectFile(accounts));
  const yes = await vscode.window.showWarningMessage(
    t('Delete {0}? The remotes and the commit identity stay as they are.', path.basename(project.file)), { modal: true }, t('Delete'));
  if (!yes) return;
  fs.rmSync(project.file, { force: true });
  await accounts.refresh();
}

module.exports = { setProject, excludeProjectFile, removeProject };
