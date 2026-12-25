'use strict';
// Putting a public key on an account: through gh for GitHub, or by hand on the server's key page.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const core = require('../core');
const gh = require('../lib/gh');
const { firstLine } = require('../lib/run');
const { KEY_SCOPE } = require('../constants');
const { openKeySettings } = require('./sshKeys');
const { inTerminal } = require('../ui/terminal');

const { t } = core;

/** Add a key to an account ({host, login}): with gh when it is signed in to it, else by hand. True when it is there. */
function uploadKey(accounts, server, account, publicKey, org) {
  return core.isGitHub(server) && accounts.ghAccount(account)?.ok ? uploadWithGh(accounts, account, publicKey) : uploadByHand(server, publicKey, org);
}

/** Add the key with gh, first asking gh for the permission to when its sign-in lacks it. */
async function uploadWithGh(accounts, account, publicKey) {
  const { host, login } = account;
  const hasScope = () => Boolean(accounts.ghAccount(account)?.scopes.includes(KEY_SCOPE));
  if (!hasScope()) {
    if (!core.same(accounts.gh.active[host], login)) await gh.switchTo(account); // gh refreshes the active account only
    vscode.window.showInformationMessage(
      t('gh needs permission to add SSH keys to {0}: in the terminal, press Enter and approve it in the browser.', login));
    const granted = await inTerminal(t('Allow gh to add SSH keys'), 'gh', ['auth', 'refresh', '--hostname', host, '--scopes', KEY_SCOPE],
      async terminal => Boolean(terminal.exitStatus) && (await accounts.readGh(true), hasScope()));
    if (!granted) {
      vscode.window.showWarningMessage(t('Without that permission, add {0} at {1} yourself.', publicKey, `${host}/settings/keys`));
      return false;
    }
  }
  const r = await gh.runAs(account, ['ssh-key', 'add', publicKey, '--title', `${os.hostname()} (Git Accounts Manager)`]);
  if (r.ok || /already (in use|exists)/i.test(r.err)) return true;
  vscode.window.showErrorMessage(`gh ssh-key add: ${firstLine(r.err)}`);
  return false;
}

/** Copy the key, open the server's SSH key page, and wait until the user says it is added. */
async function uploadByHand(server, publicKey, org) {
  await vscode.env.clipboard.writeText(fs.readFileSync(publicKey, 'utf8').trim());
  await openKeySettings(server, org);
  const added = t('I added it');
  const again = t('Open the page again');
  for (;;) {
    const answer = await vscode.window.showInformationMessage(t('Add the SSH key to your {0} account', server.name), {
      modal: true,
      detail: t('The public key ({0}) is on your clipboard. Paste it on the page that opened in your browser, save it, then continue.',
        publicKey.replace(os.homedir(), '~')),
    }, added, again);
    if (answer === again) await openKeySettings(server, org);
    else return answer === added;
  }
}

module.exports = { uploadKey };
