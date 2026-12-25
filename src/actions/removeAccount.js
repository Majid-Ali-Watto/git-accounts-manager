'use strict';
// Removing an account from this computer: its saved identity, the SSH host the setup added for it, and its gh sign-in.
// Key files and the account on the server are left alone.

const vscode = require('vscode');
const fs = require('fs');
const core = require('../core');
const gh = require('../lib/gh');
const { firstLine } = require('../lib/run');
const { SETTINGS, SSH_CONFIG } = require('../constants');
const { openKeySettings } = require('./sshKeys');

const { t } = core;

const readConfig = () => (fs.existsSync(SSH_CONFIG) ? fs.readFileSync(SSH_CONFIG, 'utf8') : '');

async function removeAccount(accounts, account) {
  account ??= (await vscode.window.showQuickPick(accounts.knownAccounts().map(a => ({ label: accounts.label(a), account: a })),
    { title: t('Remove an account from this computer') }))?.account;
  if (!account) return;
  const label = accounts.label(account);
  const alias = accounts.aliasFor(account);
  const own = alias && core.removeHostBlock(readConfig(), alias);
  const identity = core.identityOf(accounts.identities, account);

  const parts = [
    identity && { label: t('Commit name and email'), description: core.identityText(identity), run: () => removeIdentity(accounts, account) },
    own && { label: t('SSH host {0}', alias), description: t('from ~/.ssh/config'), block: own.block, run: () => removeHost(accounts, alias) },
    accounts.ghAccount(account) && { label: t('gh sign-in'), description: 'gh auth logout', run: () => signOut(account) },
  ].filter(Boolean);
  const byHand = alias && !own && accounts.endpoints[alias.toLowerCase()].explicit
    ? t('SSH host {0} wasn\'t added by this extension: remove it from your ssh config yourself.', alias) : '';
  const sentences = (...texts) => texts.filter(Boolean).join(' ');
  if (!parts.length) return void vscode.window.showInformationMessage(sentences(t('Nothing to remove for {0}.', label), byHand));
  const picked = await vscode.window.showQuickPick(parts.map(part => ({ ...part, picked: true })),
    { title: t('Remove {0} from this computer', label), placeHolder: t('What to remove'), canPickMany: true });
  if (!picked?.length) return;
  const list = picked.map(p => `• ${p.label} (${p.description})${p.block ? `\n\n${p.block}\n` : ''}`).join('\n');
  const yes = await vscode.window.showWarningMessage(t('Remove {0} from this computer?', label), {
    modal: true, detail: `${list}\n\n${sentences(t('Key files and the account on {0} are not touched.', account.host), byHand)}`,
  }, t('Remove'));
  if (!yes) return;

  const failed = [];
  for (const part of picked) {
    const error = await part.run();
    if (error) failed.push(error);
  }
  await accounts.refresh({ gh: true });
  if (failed.length) return void vscode.window.showErrorMessage(t('Couldn\'t remove all of {0}: {1}', label, failed.join('; ')));
  const server = accounts.serverOf(account);
  if (!alias || !server) return void vscode.window.showInformationMessage(sentences(t('Removed {0}.', label), byHand));
  const open = await vscode.window.showInformationMessage(
    sentences(t('Removed {0}.', label), byHand, t('Its SSH key is still in ~/.ssh and on {0}.', server.name)), t('Open SSH key settings'));
  if (open) await openKeySettings(server);
}

// each returns what went wrong, or nothing

async function removeIdentity(accounts, account) {
  const kept = Object.entries(accounts.identities).filter(([key]) => !core.sameAccount(core.parseAccountKey(key), account));
  await vscode.workspace.getConfiguration(SETTINGS).update('identities', Object.fromEntries(kept), vscode.ConfigurationTarget.Global);
}

async function removeHost(accounts, alias) {
  const now = core.removeHostBlock(readConfig(), alias); // read again: the file may have changed while the question was open
  if (!now) return t('SSH host {0} is no longer in ~/.ssh/config', alias);
  fs.writeFileSync(SSH_CONFIG, now.config, { mode: 0o600 });
  await accounts.forget(alias);
}

async function signOut(account) {
  const r = await gh.logout(account);
  if (!r.ok) return `gh auth logout: ${firstLine(r.err)}`;
}

module.exports = { removeAccount };
