'use strict';
// Switching gh's active account.

const vscode = require('vscode');
const gh = require('../lib/gh');
const { firstLine } = require('../lib/run');

async function switchGh(accounts, login) {
  const r = await gh.switchTo(login);
  if (!r.ok) return void vscode.window.showErrorMessage(`gh auth switch: ${firstLine(r.err)}`);
  await accounts.refresh({ gh: true });
  vscode.window.showInformationMessage(`gh is signed in as ${login}`);
}

async function pickGh(accounts) {
  const pick = await vscode.window.showQuickPick(
    accounts.gh.accounts.map(a => ({ label: a.login, description: a.active ? 'active' : a.ok ? '' : 'token refused' })),
    { placeHolder: 'Switch gh to' });
  if (pick) await switchGh(accounts, pick.label);
}

module.exports = { switchGh, pickGh };
