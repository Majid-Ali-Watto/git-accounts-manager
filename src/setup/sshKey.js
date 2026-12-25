'use strict';
// Step 2: the account's own SSH key and host alias, the server's host key, the public key on the account, a test.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const core = require('../core');
const { readAliases } = require('../lib/sshConfig');
const { SSH_DIR, SSH_CONFIG } = require('../constants');
const { trustHost } = require('../actions/hostKeys');
const { createKey, addToAgent } = require('../actions/sshKeys');
const { uploadKey } = require('../actions/uploadKey');
const { title } = require('./steps');

const { t } = core;

/**
 * Returns the alias the account pushes through, or null when skipped or something failed (already reported).
 * org is the account's Azure DevOps organization, for its key page.
 */
async function setUpSsh(accounts, server, account, org) {
  const { login } = account;
  const known = accounts.aliasFor(account);
  if (known) return known;
  if (!core.isLogin(login)) { // it names a key file and an ssh config block
    vscode.window.showErrorMessage(t('"{0}" doesn\'t look like a username, so no SSH key is made for it.', login));
    return null;
  }
  const choice = await vscode.window.showQuickPick([
    { label: `$(key)  ${t('Create an SSH key for {0}', login)}`, create: true,
      detail: t('Recommended: its own SSH host, so each repo pushes as the account it names') },
    { label: `$(debug-step-over)  ${t('Skip')}`, detail: accounts.ghAccount(account)
      ? t('Push over HTTPS with gh\'s sign-in instead') : t('Use HTTPS, or an SSH host you set up yourself (then run "Test SSH hosts")') },
  ], { title: title(2, t('SSH key')), ignoreFocusOut: true });
  if (!choice?.create) return null;

  const alias = core.hostAlias(server, login);
  const key = path.join(SSH_DIR, core.keyName(server, login));
  if (!(await createKey(key, login, server))) return null;
  if (!(await addHost(alias, key, server, login))) return null;
  if (!(await trustHost(alias, server, { account: accounts.ghAccount(account) && account }))) {
    vscode.window.showWarningMessage(t('ssh won\'t connect to {0} until its host key is trusted: run "Test SSH hosts" to do it later.', alias));
  }
  if (!(await uploadKey(accounts, server, account, `${key}.pub`, org))) return null;
  return (await testKey(accounts, alias, key, server, login)) ? alias : null;
}

/** Add the alias's Host block to ~/.ssh/config, after showing it; true when it is there. */
async function addHost(alias, key, server, login) {
  if (readAliases().some(h => h.alias === alias)) return true; // from an earlier try, maybe in an included file
  const config = fs.existsSync(SSH_CONFIG) ? fs.readFileSync(SSH_CONFIG, 'utf8') : '';
  const block = core.serverHostBlock(server, login, `~/.ssh/${path.basename(key)}`);
  const yes = await vscode.window.showInformationMessage(t('Add SSH host {0} to ~/.ssh/config?', alias),
    { modal: true, detail: block }, t('Add'));
  if (!yes) return false;
  fs.writeFileSync(SSH_CONFIG, core.insertHostBlock(config, block), { mode: 0o600 });
  return true;
}

/** Test the alias; a key with a passphrase is first added to the ssh-agent, in a terminal. */
async function testKey(accounts, alias, key, server, login) {
  let [result] = await accounts.testHosts([alias]);
  if (!result.ok && /permission denied/i.test(result.error)) {
    const add = await vscode.window.showInformationMessage(
      t('{0} didn\'t take the key yet. If it has a passphrase, add it to your ssh-agent (once per session).', server.name),
      t('Add to ssh-agent'));
    if (add) {
      await addToAgent(key);
      [result] = await accounts.testHosts([alias]);
    }
  }
  if (result.ok && (!result.greeted || core.same(result.greeted, login))) {
    if (!result.greeted) await accounts.remember(alias, login); // the server doesn't say who: use the name given
    return true;
  }
  vscode.window.showWarningMessage(result.greeted
    ? t('{0} signs this key in as {1}, not {2}.', server.name, result.greeted, login)
    : t('SSH host {0} isn\'t working yet: {1}. Try "Test SSH hosts" later.', alias, result.error));
  return false;
}

module.exports = { setUpSsh };
