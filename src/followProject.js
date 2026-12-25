'use strict';
// Making the command line programs follow the open repo's account: gh has one active account for the whole computer, so
// it is switched on focus; glab and az get a config folder of the account's own in this window's new terminals.

const vscode = require('vscode');
const path = require('path');
const core = require('./core');
const gh = require('./lib/gh');
const { TOOLS, terminalEnv } = require('./lib/cliProfiles');
const { firstLine } = require('./lib/run');

/** In a GitHub project, switch gh to the project's account. */
async function followProject(accounts) {
  const { repo, state } = accounts;
  const want = state?.want;
  if (!repo?.project?.account || !want || !core.isGitHub(accounts.serverOf(want))) return;
  if (!accounts.settings.get('switchGhForProject', true) || !vscode.window.state.focused || gh.tokenVariable(want.host)) return;
  const active = accounts.gh.active[want.host];
  if (!active || core.same(active, want.login)) return;
  if (!accounts.ghAccount(want)?.ok) return; // the menu offers to sign in
  const attempt = `${core.accountKey(want)}<-${active}`;
  if (accounts.failedSwitch === attempt) return; // don't repeat an error on every focus
  if (core.sameAccount(accounts.keepGh.get(repo.root), { host: want.host, login: active })) return; // the user chose Undo
  const r = await gh.switchTo(want);
  if (!r.ok) {
    accounts.failedSwitch = attempt;
    return void vscode.window.showErrorMessage(core.t('gh auth switch to {0}: {1}', want.login, firstLine(r.err)));
  }
  accounts.failedSwitch = null;
  accounts.keepGh.delete(repo.root);
  vscode.window.setStatusBarMessage(core.t('gh switched to {0} for {1}', want.login, path.basename(repo.root)), 4000);
  await accounts.refresh({ gh: true });
}

/** Set the variables glab and az read in this window's new terminals, for the open repo's account. */
function followInTerminals(accounts) {
  const variables = accounts.context.environmentVariableCollection;
  const want = accounts.state?.want;
  const env = want ? terminalEnv(accounts.serverOf(want), want) : {};
  for (const { variable } of Object.values(TOOLS)) {
    // only real changes: VS Code marks open terminals as outdated on each
    if (variables.get(variable)?.value === env[variable]) continue;
    if (env[variable]) variables.replace(variable, env[variable]);
    else variables.delete(variable);
  }
}

module.exports = { followProject, followInTerminals };
