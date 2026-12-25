'use strict';
// Trusting a server's SSH host key: from GitHub's API over HTTPS, or by showing the scanned fingerprints first.

const vscode = require('vscode');
const core = require('../core');
const gh = require('../lib/gh');
const ssh = require('../lib/ssh');

const { t } = core;

/**
 * Make sure known_hosts has the host key of the server an alias reaches. github.com's keys come from its API (no
 * question needed); others are scanned and shown with a link to the published fingerprints before they are added.
 * account lets the GitHub API call act as one gh knows. Returns true when the key is known afterwards.
 */
async function trustHost(alias, server, { account } = {}) {
  const { hostname, port } = await ssh.settingsOf(alias);
  if (!hostname) return false;
  if (await ssh.isKnownHost(hostname, port)) return true;
  if (server.host === 'github.com' && (await trustFromGitHub(hostname, port, account))) return true;

  const scan = await ssh.scanHostKeys(hostname, port);
  if (scan.lines.length === 0) {
    vscode.window.showErrorMessage(t('Couldn\'t read the host key of {0}: {1}', hostname, scan.error || t('no answer')));
    return false;
  }
  for (;;) {
    const trust = t('Trust');
    const open = t('Open published fingerprints');
    const answer = await vscode.window.showWarningMessage(t('Trust the SSH host key of {0}?', core.knownHostName(hostname, port)), {
      modal: true,
      detail: `${t('ssh hasn\'t connected to this server before. Check that one of these fingerprints matches what {0} publishes before trusting it:', server.name)}\n\n${scan.fingerprints.join('\n')}`,
    }, ...(server.fingerprints ? [trust, open] : [trust]));
    if (answer === open) {
      await vscode.env.openExternal(vscode.Uri.parse(server.fingerprints));
      continue;
    }
    if (answer !== trust) return false;
    ssh.addKnownHosts(scan.lines);
    return true;
  }
}

/** Add github.com's host keys, read from api.github.com/meta over HTTPS; false when gh couldn't fetch them. */
async function trustFromGitHub(hostname, port, account) {
  const args = ['api', 'meta', '--jq', '.ssh_keys[]'];
  const meta = account ? await gh.runAs(account, args) : await gh.run(args);
  const keys = meta.out.split('\n').filter(k => /^(ssh-\S+|ecdsa-\S+) \S+$/.test(k));
  if (keys.length === 0) return false;
  ssh.addKnownHosts(keys.map(k => `${core.knownHostName(hostname, port)} ${k}`));
  return true;
}

module.exports = { trustHost };
