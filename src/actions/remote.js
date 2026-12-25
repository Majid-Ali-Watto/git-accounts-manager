'use strict';
// Pointing a remote at the SSH host alias of the account a repo should push as.

const vscode = require('vscode');
const core = require('../core');
const { run, firstLine } = require('../lib/run');
const identity = require('./identity');

const { t } = core;

/** Point a remote (the one the repo pushes to by default) at the SSH alias of an account on the same server, and use its identity. */
async function pushAs(accounts, name = accounts.repo.remoteName) {
  const { server, slug } = remoteOf(accounts, name);
  const choices = Object.values(accounts.endpoints).filter(e => e.login && core.same(e.server.host, server.host));
  if (choices.length === 0) {
    return void vscode.window.showWarningMessage(
      t('No SSH host signs in to {0} yet: add an account or run "Test SSH hosts"', server.name));
  }
  const pick = await vscode.window.showQuickPick(
    choices.map(e => ({ label: e.login, description: t('SSH host {0}', e.alias), alias: e.alias })),
    { placeHolder: t('Push {0} as', slug ?? name) });
  if (!pick) return;
  const before = remoteOf(accounts, name).url;
  const error = await setRemote(accounts, pick.alias, name);
  if (error) return void vscode.window.showErrorMessage(error);
  await accounts.refresh({ gh: true });
  vscode.window.showInformationMessage(`${name}: ${core.displayRemote(before)} → ${core.displayRemote(remoteOf(accounts, name).url)}`);
  if (name !== accounts.repo.remoteName) return;
  const account = { host: server.host, login: pick.label };
  const saved = accounts.identityFor(account);
  if (!saved) await identity.editIdentity(accounts, account);
  else if (core.identityDiffers(accounts.repo, saved)) await identity.useIdentity(accounts, account);
}

/** A remote of the open repo as {name, url, pushUrls, server, slug}. */
function remoteOf({ repo, state }, name) {
  if (name === repo.remoteName) return { name, url: repo.remote, pushUrls: repo.pushUrls, server: state.server, slug: state.slug };
  return { ...repo.otherRemotes.find(r => r.name === name), ...state.others.find(r => r.name === name) };
}

/**
 * Point a remote at the repo through an SSH alias; returns what went wrong, or nothing. When it pushes to a URL of its
 * own (remote.<name>.pushurl), that one is changed: the fetch URL may be another repo, such as a fork's upstream.
 */
async function setRemote(accounts, alias, name) {
  const { url: old, pushUrls, server, slug } = remoteOf(accounts, name);
  if (!slug) return t('Can\'t tell the repo\'s path from {0} ({1})', name, core.displayRemote(old));
  const url = core.sshRemote(server, alias, slug);
  if (url === old) return undefined;
  if (pushUrls.length > 1) return t('{0} pushes to {1} URLs. Change them with "git remote set-url --push {0}".', name, pushUrls.length);
  const r = await run('git', ['remote', 'set-url', ...(pushUrls.length ? ['--push'] : []), name, url], accounts.repo.root);
  return r.ok ? undefined : `git remote set-url: ${core.hideCredentials(firstLine(r.err))}`;
}

module.exports = { pushAs, setRemote };
