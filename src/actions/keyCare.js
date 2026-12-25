'use strict';
// Looking after an account's SSH key: its age and passphrase, setting a passphrase, and replacing it with a new key.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const core = require('../core');
const ssh = require('../lib/ssh');
const { SSH_CONFIG } = require('../constants');
const { inTerminal } = require('../ui/terminal');
const { copyPublicKey, openKeySettings, createKey, addToAgent } = require('./sshKeys');
const { trustHost } = require('./hostKeys');
const { uploadKey } = require('./uploadKey');

const { t } = core;

/** A key's description: "ED25519, 400 days old, no passphrase". */
function describeKey({ type, days, passphrase }) {
  return [type, days === 1 ? t('1 day old') : t('{0} days old', days),
    passphrase === null ? '' : passphrase ? t('has a passphrase') : t('no passphrase')].filter(Boolean).join(', ');
}

/** Pick an account with an SSH host, then what to do with its key. */
async function manageKey(accounts, account) {
  const usable = accounts.knownAccounts().filter(a => accounts.aliasFor(a));
  if (!account && !usable.length) return void vscode.window.showInformationMessage(t('No account has an SSH host yet.'));
  account ??= (await vscode.window.showQuickPick(usable.map(a => ({ label: accounts.label(a), description: accounts.aliasFor(a), account: a })),
    { title: t('SSH key of') }))?.account;
  if (!account) return;
  const alias = accounts.aliasFor(account);
  const publicKey = await ssh.publicKeyOf(alias);
  if (!publicKey) return void vscode.window.showWarningMessage(t('No .pub file found for the keys SSH host {0} uses', alias));
  const key = publicKey.replace(/\.pub$/, '');
  const info = await ssh.keyInfo(publicKey);
  const pick = await vscode.window.showQuickPick([
    { label: `$(lock)  ${info.passphrase ? t('Change its passphrase') : t('Set a passphrase')}`, action: () => setPassphrase(key),
      detail: info.passphrase ? undefined : t('Without one, anyone who copies the key file can push as {0}', account.login) },
    { label: `$(sync)  ${t('Replace it with a new key')}`, action: () => rotateKey(accounts, account, alias, key),
      detail: t('Makes a new key, adds it to the account and tests it. The old one keeps working until you delete it.') },
    { label: `$(copy)  ${t('Copy public key')}`, action: () => copyPublicKey(alias) },
    { label: `$(link-external)  ${t('Open SSH key settings')}`, action: () => openKeySettings(accounts.serverOf(account)) },
  ], { title: t('SSH key of {0}', accounts.label(account)), placeHolder: `${path.basename(key)}: ${describeKey(info)}` });
  await pick?.action();
}

/** ssh-keygen changes the passphrase in a terminal, where it asks for the old and the new one. */
async function setPassphrase(key) {
  const ok = await inTerminal(t('Passphrase'), 'ssh-keygen', ['-p', '-f', key], async terminal => terminal.exitStatus?.code === 0);
  if (!ok) return void vscode.window.showWarningMessage(t('The passphrase wasn\'t changed.'));
  const add = t('Add to ssh-agent');
  const answer = await vscode.window.showInformationMessage(
    t('The passphrase of {0} is set. The ssh-agent can remember it, so you don\'t type it at every push.', path.basename(key)), add);
  if (answer === add) await addToAgent(key);
}

const readConfig = () => (fs.existsSync(SSH_CONFIG) ? fs.readFileSync(SSH_CONFIG, 'utf8') : '');
const writeConfig = text => fs.writeFileSync(SSH_CONFIG, text, { mode: 0o600 });

/** A name for the new key next to the old one: its name with today's date, and a number when that is taken. */
function nextKeyName(key) {
  const base = `${key.replace(/_\d{8}(_\d+)?$/, '')}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
  for (let i = 1; ; i++) {
    const name = i === 1 ? base : `${base}_${i}`;
    if (!fs.existsSync(name) && !fs.existsSync(`${name}.pub`)) return name;
  }
}

/** Make a new key, put it on the account, and switch the SSH host to it; back to the old key when it doesn't sign in. */
async function rotateKey(accounts, account, alias, oldKey) {
  const server = accounts.serverOf(account);
  const key = nextKeyName(oldKey);
  const inConfig = `~/.ssh/${path.basename(key)}`;
  if (path.dirname(key) !== path.dirname(SSH_CONFIG) || core.replaceKeyFile(readConfig(), alias, inConfig) === null) {
    return void vscode.window.showWarningMessage(
      t('SSH host {0} wasn\'t added by this extension, so its key is yours to replace: make one with ssh-keygen and change IdentityFile in your ssh config.', alias));
  }
  const replace = t('Replace');
  const answer = await vscode.window.showInformationMessage(t('Replace the SSH key of {0}?', accounts.label(account)), {
    modal: true, detail: t('In ~/.ssh/config, SSH host {0} will use {1} instead of {2}.', alias, inConfig, `~/.ssh/${path.basename(oldKey)}`),
  }, replace);
  if (answer !== replace) return;
  if (!(await createKey(key, account.login, server))) return;
  if (!(await uploadKey(accounts, server, account, `${key}.pub`))) {
    return void vscode.window.showWarningMessage(t('SSH host {0} still uses the old key. The new one is {1}.', alias, inConfig));
  }
  const updated = core.replaceKeyFile(readConfig(), alias, inConfig); // read again: this took a while
  if (updated === null) return void vscode.window.showErrorMessage(t('SSH host {0} is no longer in ~/.ssh/config', alias));
  writeConfig(updated);
  await trustHost(alias, server);
  if ((await ssh.keyInfo(`${key}.pub`)).passphrase) await addToAgent(key);
  const [result] = await accounts.testHosts([alias]);
  if (!result.ok || (result.greeted && !core.same(result.greeted, account.login))) {
    const back = core.replaceKeyFile(readConfig(), alias, `~/.ssh/${path.basename(oldKey)}`);
    if (back !== null) writeConfig(back);
    await accounts.remember(alias, account.login);
    await accounts.refresh();
    return void vscode.window.showErrorMessage(t('The new key doesn\'t sign in as {0} ({1}), so SSH host {2} uses the old one again.',
      account.login, result.greeted || result.error, alias));
  }
  if (!result.greeted) await accounts.remember(alias, account.login);
  await accounts.refresh();
  const open = t('Open SSH key settings');
  const done = await vscode.window.showInformationMessage(
    t('SSH host {0} uses the new key. Delete the old one from {1}, then {2} from this computer.', alias, server.name, `~/.ssh/${path.basename(oldKey)}`), open);
  if (done === open) await openKeySettings(server);
}

module.exports = { describeKey, manageKey };
