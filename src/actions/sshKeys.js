'use strict';
// SSH key files: copying a public key, the server's page for keys, creating one, and the ssh-agent.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const { t } = require('../core');
const ssh = require('../lib/ssh');
const { run } = require('../lib/run');
const { SSH_DIR } = require('../constants');
const { inTerminal } = require('../ui/terminal');

/** Copy the public key ssh offers through an alias to the clipboard. */
async function copyPublicKey(alias) {
  const file = await ssh.publicKeyOf(alias);
  if (!file) return void vscode.window.showWarningMessage(t('No .pub file found for the keys SSH host {0} uses', alias));
  await vscode.env.clipboard.writeText(fs.readFileSync(file, 'utf8').trim());
  vscode.window.showInformationMessage(t('Copied {0}', file.replace(os.homedir(), '~')));
}

/** Open the server's page for adding SSH keys (for Azure DevOps, the organization's, when given). */
async function openKeySettings(server, org) {
  if (!server.keyPage) return void vscode.window.showInformationMessage(t('Add the key in your user settings on {0}.', server.host));
  await vscode.env.openExternal(vscode.Uri.parse(server.keyPage(server.host, org)));
}

/** ssh-keygen in a terminal (it asks for the passphrase there); an existing key pair is reused, never replaced. */
async function createKey(key, login, server) {
  fs.mkdirSync(SSH_DIR, { recursive: true, mode: 0o700 });
  if (fs.existsSync(`${key}.pub`)) return true;
  if (fs.existsSync(key)) {
    vscode.window.showErrorMessage(t('{0} exists without {0}.pub. Move it away, or restore the .pub, and try again.', key));
    return false;
  }
  vscode.window.showInformationMessage(t('In the terminal, type a passphrase for the new key, twice. You type it when you push, unless your ssh-agent remembers it. Empty means none: then anyone who copies the key file can push as {0}.', login));
  const type = server.keyType === 'rsa' ? ['-t', 'rsa', '-b', '4096'] : ['-t', 'ed25519'];
  const made = await inTerminal(t('SSH key for {0}', login), 'ssh-keygen',
    [...type, '-C', `${login}@${server.host} (${os.hostname()})`, '-f', key], async () => fs.existsSync(`${key}.pub`));
  if (!made) vscode.window.showWarningMessage(t('The SSH key wasn\'t created.'));
  return made;
}

/** `ssh-add` a private key in a terminal, where it asks for the passphrase; true when the agent has it. */
async function addToAgent(key) {
  const fingerprint = (await run('ssh-keygen', ['-lf', `${key}.pub`])).out.split(' ')[1];
  return inTerminal('ssh-add', 'ssh-add', [key],
    async () => Boolean(fingerprint) && (await run('ssh-add', ['-l'])).out.includes(fingerprint));
}

module.exports = { copyPublicKey, openKeySettings, createKey, addToAgent };
