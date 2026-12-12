'use strict';
// Settings saved under the extension's earlier names (GitHub Accounts "githubAccounts.*", Git Account Guard
// "gitAccountGuard.*") are copied over once, unless the same setting is already set under the current name.

const vscode = require('vscode');
const { SETTINGS, LEGACY_SETTINGS } = require('./constants');

const DONE = 'migratedSettings';
const KEYS = ['identities', 'switchGhForProject', 'selfHostedServers', 'folderAccounts'];

async function migrateSettings(context) {
  if (context.globalState.get(DONE)) return;
  const now = vscode.workspace.getConfiguration(SETTINGS);
  for (const key of KEYS) {
    const current = now.inspect(key)?.globalValue;
    if (current !== undefined && !(typeof current === 'object' && Object.keys(current).length === 0)) continue;
    const value = LEGACY_SETTINGS.map(section => vscode.workspace.getConfiguration(section).get(key))
      .find(v => v !== undefined && v !== null && !(typeof v === 'object' && Object.keys(v).length === 0));
    if (value === undefined) continue;
    await now.update(key, key === 'identities' ? withHosts(value) : value, vscode.ConfigurationTarget.Global);
  }
  await context.globalState.update(DONE, true);
}

/** Identities keyed by a bare login (GitHub Accounts) become "github.com/login" keys. */
function withHosts(identities) {
  return Object.fromEntries(Object.entries(identities).map(([key, identity]) => [key.includes('/') ? key : `github.com/${key}`, identity]));
}

module.exports = { migrateSettings };
