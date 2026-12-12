'use strict';
// Step 1, first half: which server the account is on. Self-hosted servers are saved to the settings.

const vscode = require('vscode');
const core = require('../core');
const { SETTINGS } = require('../constants');
const { title } = require('./steps');

const KIND_LABELS = { github: 'GitHub Enterprise Server', gitlab: 'GitLab', gitea: 'Gitea or Forgejo', other: 'Another git server' };

/** The server for the new account, or null when cancelled. */
async function pickServer(accounts) {
  const selfHosted = accounts.selfHosted;
  const pick = await vscode.window.showQuickPick([
    ...core.SERVERS.map(s => core.serverFor(s.host)).map(s => ({ label: `$(${s.icon})  ${s.name}`, description: s.host, host: s.host })),
    ...Object.entries(selfHosted).map(([host, kind]) => ({ label: `$(server)  ${host}`, description: `self-hosted ${KIND_LABELS[kind]}`, host })),
    { label: '$(add)  Self-hosted server…', description: 'GitHub Enterprise, GitLab, Gitea, Forgejo or another', other: true },
  ], { title: title(1, 'server'), placeHolder: 'Where is the account?', ignoreFocusOut: true });
  if (!pick) return null;
  if (!pick.other) return core.serverFor(pick.host, selfHosted);

  const host = await vscode.window.showInputBox({
    title: title(1, 'self-hosted server'), prompt: 'The server\'s host name, as in its clone URLs', placeHolder: 'git.example.com',
    ignoreFocusOut: true, validateInput: v => (core.isHost(v.trim()) ? null : 'A host name like git.example.com'),
  });
  if (!host) return null;
  const kind = await vscode.window.showQuickPick(core.SELF_HOSTED_KINDS.map(k => ({ label: KIND_LABELS[k], kind: k })),
    { title: title(1, `what runs on ${host.trim()}`), ignoreFocusOut: true });
  if (!kind) return null;
  const servers = { ...vscode.workspace.getConfiguration(SETTINGS).get('selfHostedServers', {}), [host.trim().toLowerCase()]: kind.kind };
  await vscode.workspace.getConfiguration(SETTINGS).update('selfHostedServers', servers, vscode.ConfigurationTarget.Global);
  return core.serverFor(host.trim(), servers);
}

module.exports = { pickServer };
