'use strict';
// Switching gh's active account.

const vscode = require('vscode');
const { t, accountKey } = require('../core');
const gh = require('../lib/gh');
const { firstLine } = require('../lib/run');

/** What is wrong with a gh account, or ''. */
function ghNote(account) {
  return account.timedOut ? t('{0} didn\'t answer', account.host) : account.ok ? '' : t('token refused');
}

async function switchGh(accounts, account) {
  const r = await gh.switchTo(account);
  if (!r.ok) return void vscode.window.showErrorMessage(`gh auth switch: ${firstLine(r.err)}`);
  await accounts.refresh({ gh: true });
  vscode.window.showInformationMessage(t('gh is signed in as {0}', accounts.label(account)));
}

async function pickGh(accounts) {
  const pick = await vscode.window.showQuickPick(
    accounts.gh.accounts.map(a => ({ label: accounts.label(a), description: [a.active && t('active'), ghNote(a)].filter(Boolean).join(' · '),
      account: a, key: accountKey(a) })),
    { placeHolder: t('Switch gh to') });
  if (pick) await switchGh(accounts, pick.account);
}

module.exports = { ghNote, switchGh, pickGh };
