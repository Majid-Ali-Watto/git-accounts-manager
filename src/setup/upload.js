'use strict';
// Putting the public key on the account: through gh for github.com, or by hand on the server's key page.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const core = require('../core');
const gh = require('../lib/gh');
const { firstLine } = require('../lib/run');
const { GH_HOST, KEY_SCOPE } = require('../constants');
const { openKeySettings } = require('../actions/sshKeys');
const { inTerminal } = require('../ui/terminal');

/** Add the key to a github.com account with gh, first asking gh for the permission to when its sign-in lacks it. */
async function uploadToGitHub(accounts, login, publicKey) {
  const account = () => accounts.gh.accounts.find(a => core.same(a.login, login));
  if (!account()?.scopes.includes(KEY_SCOPE)) {
    if (!core.same(accounts.gh.active, login)) await gh.switchTo(login); // gh refreshes the active account only
    vscode.window.showInformationMessage(
      `gh needs permission to add SSH keys to ${login}: in the terminal, press Enter and approve it in the browser.`);
    const granted = await inTerminal('Allow gh to add SSH keys', 'gh',
      ['auth', 'refresh', '--hostname', GH_HOST, '--scopes', KEY_SCOPE],
      async () => (await accounts.readGh(true), Boolean(account()?.scopes.includes(KEY_SCOPE))));
    if (!granted) {
      vscode.window.showWarningMessage(`Without that permission, add ${publicKey} at github.com/settings/keys yourself.`);
      return false;
    }
  }
  const r = await gh.withToken(await gh.token(login), ['ssh-key', 'add', publicKey, '--title', `${os.hostname()} (Git Accounts Manager)`]);
  if (r.ok || /already (in use|exists)/i.test(r.err)) return true;
  vscode.window.showErrorMessage(`gh ssh-key add: ${firstLine(r.err)}`);
  return false;
}

/** Copy the key, open the server's SSH key page, and wait until the user says it is added. */
async function uploadByHand(server, publicKey, org) {
  await vscode.env.clipboard.writeText(fs.readFileSync(publicKey, 'utf8').trim());
  await openKeySettings(server, org);
  for (;;) {
    const answer = await vscode.window.showInformationMessage(`Add the SSH key to your ${server.name} account`, {
      modal: true,
      detail: `The public key (${publicKey.replace(os.homedir(), '~')}) is on your clipboard. Paste it on the page that `
        + 'opened in your browser, save it, then continue.',
    }, 'I added it', 'Open the page again');
    if (answer === 'Open the page again') await openKeySettings(server, org);
    else return answer === 'I added it';
  }
}

module.exports = { uploadToGitHub, uploadByHand };
