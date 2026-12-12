'use strict';
// Step 1, second half, for servers other than github.com: the account's username (or a name for it).

const vscode = require('vscode');
const core = require('../core');
const { title } = require('./steps');

/** {login, org} for the new account, or null when cancelled. org is only asked for Azure DevOps (for its key page). */
async function askLogin(server) {
  const azure = server.kind === 'azure';
  const login = await vscode.window.showInputBox({
    title: title(1, azure ? 'account name' : 'username'),
    prompt: azure ? 'A name for this Azure DevOps account, such as work or the organization (Azure DevOps doesn\'t say who you are over SSH)'
      : `Your username on ${server.name === 'Git server' ? server.host : server.name}`,
    ignoreFocusOut: true, validateInput: v => (core.isLogin(v.trim()) ? null : 'Letters, digits, ".", "_" or "-"'),
  });
  if (!login) return null;
  let org;
  if (azure) {
    org = await vscode.window.showInputBox({
      title: title(1, 'organization'), prompt: 'Your Azure DevOps organization, to open its SSH keys page (optional)',
      placeHolder: 'my-org', ignoreFocusOut: true,
      validateInput: v => (!v || /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(v) ? null : 'Letters, digits and "-"'),
    });
    if (org === undefined) return null;
  }
  return { login: login.trim(), org: org || undefined };
}

module.exports = { askLogin };
