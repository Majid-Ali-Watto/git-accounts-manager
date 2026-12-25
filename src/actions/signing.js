'use strict';
// Which key an account signs its commits with: its SSH key, another one, a GPG key, or none.

const vscode = require('vscode');
const fs = require('fs');
const core = require('../core');
const ssh = require('../lib/ssh');
const { run } = require('../lib/run');
const { tilde } = require('../repo');
const { openKeySettings } = require('./sshKeys');
const { pickAccount, saveIdentity, offerIdentity } = require('./identity');

const { t } = core;

async function setSigning(accounts, account) {
  account ??= await pickAccount(accounts, t('Sign commits as'));
  if (!account) return;
  const label = accounts.label(account);
  const current = core.identityOf(accounts.identities, account) ?? {};
  const alias = accounts.aliasFor(account);
  const own = alias && (await ssh.publicKeyOf(alias));
  const gpg = core.parseGpgKeys((await run('gpg', ['--list-secret-keys', '--with-colons'])).out);
  const note = key => (key && core.same(key, current.signingKey) ? t('current') : '');
  const pick = await vscode.window.showQuickPick([
    ...(own ? [{ label: `$(key)  ${t('Its SSH key')}`, description: note(tilde(own)), detail: tilde(own), key: tilde(own) }] : []),
    ...gpg.map(({ id, user }) => ({ label: `$(shield)  ${t('GPG key {0}', id.slice(-16))}`, description: note(id), detail: user, key: id })),
    { label: `$(folder-opened)  ${t('Another SSH public key…')}`, file: true },
    { label: `$(circle-slash)  ${t('Don\'t sign as this account')}`, description: current.signingKey ? '' : t('current'), key: null },
  ], { title: t('Sign commits as {0} with', label) });
  if (!pick) return;
  const key = pick.file ? await pickKeyFile() : pick.key;
  if (key === undefined) return;
  const { signingKey: _, ...rest } = current;
  await saveIdentity(accounts, account, key ? { ...rest, signingKey: key } : rest);
  await offerIdentity(accounts, account);
  if (key) await offerUpload(accounts, account, key);
}

async function pickKeyFile() {
  const file = (await vscode.window.showOpenDialog({ canSelectMany: false, filters: { [t('SSH public keys')]: ['pub'] } }))?.[0]?.fsPath;
  if (!file) return undefined;
  if (core.isSigningKey(file)) return tilde(file);
  return void vscode.window.showErrorMessage(t('{0} isn\'t a public key file (.pub)', file));
}

/** Servers show commits as verified only when they have the key, on GitHub added a second time, as a signing key. */
async function offerUpload(accounts, account, key) {
  const server = accounts.serverOf(account);
  if (!server?.keyPage || !key.endsWith('.pub')) return;
  const copy = t('Copy key and open settings');
  const answer = await vscode.window.showInformationMessage(server.kind === 'github'
    ? t('For "Verified" commits, add {0} to {1} with the key type "Signing Key".', key, server.name)
    : t('For verified commits, {0} needs {1} as a signing key too.', server.name, key), copy);
  if (answer !== copy) return;
  await vscode.env.clipboard.writeText(fs.readFileSync(ssh.homePath(key), 'utf8').trim());
  await openKeySettings(server);
}

module.exports = { setSigning };
