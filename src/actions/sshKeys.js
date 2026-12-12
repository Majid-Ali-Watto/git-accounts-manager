'use strict';
// An account's public key: copying it, and opening the page of its server where SSH keys are added.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const ssh = require('../lib/ssh');

/** Copy the public key ssh offers through an alias to the clipboard. */
async function copyPublicKey(alias) {
  const file = await ssh.publicKeyOf(alias);
  if (!file) return void vscode.window.showWarningMessage(`No .pub file found for the keys SSH host ${alias} uses`);
  await vscode.env.clipboard.writeText(fs.readFileSync(file, 'utf8').trim());
  vscode.window.showInformationMessage(`Copied ${file.replace(os.homedir(), '~')}`);
}

/** Open the server's page for adding SSH keys (for Azure DevOps, the organization's, when given). */
async function openKeySettings(server, org) {
  if (!server.keyPage) return void vscode.window.showInformationMessage(`Add the key in ${server.host}'s user settings.`);
  await vscode.env.openExternal(vscode.Uri.parse(server.keyPage(server.host, org)));
}

module.exports = { copyPublicKey, openKeySettings };
