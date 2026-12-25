'use strict';
// Step 1, first half: which server the account is on. Self-hosted servers are saved to the settings.

const vscode = require('vscode');
const core = require('../core');
const { SETTINGS } = require('../constants');
const { title } = require('./steps');

const { t } = core;

const kindLabel = kind => ({ github: 'GitHub Enterprise Server', gitlab: 'GitLab', gitea: t('Gitea or Forgejo'), other: t('Another git server') })[kind];

/** The server for the new account, or null when cancelled. */
async function pickServer(accounts) {
  const selfHosted = accounts.selfHosted;
  const pick = await vscode.window.showQuickPick([
    ...core.SERVERS.map(s => core.serverFor(s.host)).map(s => ({ label: `$(${s.icon})  ${s.name}`, description: s.host, host: s.host })),
    ...Object.entries(selfHosted).map(([host, kind]) => ({ label: `$(server)  ${host}`, description: t('self-hosted {0}', kindLabel(kind)), host })),
    { label: `$(add)  ${t('Self-hosted server…')}`, description: t('GitHub Enterprise, GitLab, Gitea, Forgejo or another'), other: true },
  ], { title: title(1, t('server')), placeHolder: t('Where is the account?'), ignoreFocusOut: true });
  if (!pick) return null;
  if (!pick.other) return core.serverFor(pick.host, selfHosted);

  const host = await vscode.window.showInputBox({
    title: title(1, t('self-hosted server')), prompt: t('The server\'s host name, as in its clone URLs'), placeHolder: 'git.example.com',
    ignoreFocusOut: true, validateInput: v => (core.isHost(v.trim()) ? null : t('A host name like git.example.com')),
  });
  if (!host) return null;
  const kind = await vscode.window.showQuickPick(core.SELF_HOSTED_KINDS.map(k => ({ label: kindLabel(k), kind: k })),
    { title: title(1, t('what runs on {0}', host.trim())), ignoreFocusOut: true });
  if (!kind) return null;
  const servers = { ...vscode.workspace.getConfiguration(SETTINGS).get('selfHostedServers', {}), [host.trim().toLowerCase()]: kind.kind };
  await vscode.workspace.getConfiguration(SETTINGS).update('selfHostedServers', servers, vscode.ConfigurationTarget.Global);
  return core.serverFor(host.trim(), servers);
}

module.exports = { pickServer };
