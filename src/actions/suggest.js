'use strict';
// Offering to pin a repo to the account its owner's repos use, when the repo would push as another one.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const { SETTINGS } = require('../constants');
const { setProject } = require('./project');

const { t } = core;
const DISMISSED = 'suggestionsDismissed'; // global state: repo roots
const asked = new Set(); // roots asked about since VS Code started

/** The account to suggest for the open repo, as {account, owner}, or null when it has a project account. */
function suggestion(accounts) {
  const { repo, state } = accounts;
  return repo && !repo.project ? core.suggestAccount(state ?? {}, accounts.knownAccounts(), accounts.owners) : null;
}

async function offerSuggestion(accounts) {
  const { repo, state, context } = accounts;
  const found = suggestion(accounts);
  if (!found || !accounts.gh.loaded || !vscode.window.state.focused || asked.has(repo.root)) return;
  if (!state.account || core.sameAccount(found.account, state.account)) return; // right already, or not known yet
  if (!accounts.settings.get('suggestAccounts', true) || context.globalState.get(DISMISSED, []).includes(repo.root)) return;
  asked.add(repo.root);
  const use = t('Use {0}', found.account.login);
  const no = t('Not here');
  const never = t('Don\'t suggest accounts');
  const answer = await vscode.window.showInformationMessage(t('{0} pushes as {1}, but repos of {2} usually use {3}.', path.basename(repo.root),
    state.account.login, found.owner, accounts.label(found.account)), use, no, never);
  if (answer === no) await context.globalState.update(DISMISSED, [...context.globalState.get(DISMISSED, []), repo.root].slice(-500));
  if (answer === never) await vscode.workspace.getConfiguration(SETTINGS).update('suggestAccounts', false, vscode.ConfigurationTarget.Global);
  if (answer === use) await setProject(await accounts.forRepo(repo.root), found.account); // another repo may be open by now
}

module.exports = { suggestion, offerSuggestion };
