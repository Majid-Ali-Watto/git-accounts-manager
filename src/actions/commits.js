'use strict';
// Commits made as the wrong account that aren't pushed yet: choosing them and rewriting them as the right one.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const { changeIdentity, moveHead } = require('../lib/history');
const { reportErrors } = require('../log');

const { t } = core;

async function fixCommits(accounts) {
  const { repo, state } = accounts;
  const identity = state?.want && accounts.identityFor(state.want);
  if (!state?.commits.length) return void vscode.window.showInformationMessage(t('No unpushed commit here uses another of your emails.'));
  const as = core.identityText({ name: identity.name, email: identity.email });
  const picked = await vscode.window.showQuickPick(state.commits.map(c => ({
    label: c.subject || c.sha.slice(0, 7), description: `${c.sha.slice(0, 7)} · ${c.name} <${c.email}>`, sha: c.sha, picked: true,
  })), { title: t('Commits to change to {0}', as), placeHolder: t('Only commits that aren\'t pushed are listed'), canPickMany: true });
  if (!picked?.length) return;
  const change = t('Change');
  const answer = await vscode.window.showWarningMessage(
    picked.length === 1 ? t('Change the author of 1 commit to {0}?', as) : t('Change the author of {0} commits to {1}?', picked.length, as),
    { modal: true, detail: t('They and the commits after them on this branch get new ids, and lose their signatures. Files, messages and dates stay. Other branches and tags keep the old commits.') },
    change);
  if (answer !== change) return;
  const { from, to } = await changeIdentity(repo.root, picked.map(p => p.sha), identity);
  await accounts.refresh();
  const undo = t('Undo');
  vscode.window.showInformationMessage(
    picked.length === 1 ? t('1 commit in {0} is now by {1}', path.basename(repo.root), as)
      : t('{0} commits in {1} are now by {2}', picked.length, path.basename(repo.root), as), undo)
    .then(button => reportErrors(async () => {
      if (button !== undo) return;
      await moveHead(repo.root, from, to); // fails when there are newer commits, which would be lost
      await accounts.refresh();
      vscode.window.showInformationMessage(t('{0} is back to how it was', path.basename(repo.root)));
    }));
}

module.exports = { fixCommits };
