'use strict';
// Pointing origin at the SSH host alias of the account a repo should push as.

const vscode = require('vscode');
const core = require('../core');
const { run, firstLine } = require('../lib/run');
const identity = require('./identity');

/** Point origin at the SSH alias of an account on the same server, then offer its identity. */
async function pushAs(accounts) {
  const { server, slug } = accounts.state;
  const choices = Object.values(accounts.endpoints).filter(e => e.login && core.same(e.server.host, server.host));
  if (choices.length === 0) {
    return void vscode.window.showWarningMessage(`No SSH host signs in to ${server.name} yet: add an account or run "Test SSH hosts"`);
  }
  const pick = await vscode.window.showQuickPick(
    choices.map(e => ({ label: e.login, description: `SSH host ${e.alias}`, alias: e.alias })),
    { placeHolder: `Push ${slug} as` });
  if (!pick || !(await setRemote(accounts, pick.alias))) return;
  await accounts.refresh({ gh: true });
  const account = { host: server.host, login: pick.label };
  const saved = accounts.identityFor(account);
  if (!saved) await identity.editIdentity(accounts, account);
  else if (!core.same(accounts.repo.email, saved.email)) await identity.useIdentity(accounts, account);
}

/** Point origin at the repo through an SSH alias; false when it can't or git refused. */
async function setRemote(accounts, alias) {
  const { repo, state } = accounts;
  if (!state?.slug) {
    vscode.window.showErrorMessage(`Can't tell the repo's path from origin (${repo.remote})`);
    return false;
  }
  const url = core.sshRemote(state.server, alias, state.slug);
  if (url === repo.remote) return true;
  const r = await run('git', ['remote', 'set-url', 'origin', url], repo.root);
  if (!r.ok) {
    vscode.window.showErrorMessage(`git remote set-url: ${firstLine(r.err)}`);
    return false;
  }
  vscode.window.showInformationMessage(`origin: ${repo.remote} → ${url}`);
  return true;
}

module.exports = { pushAs, setRemote };
