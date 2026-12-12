'use strict';
// Trusting a server's SSH host key: from GitHub's API over HTTPS, or by showing the scanned fingerprints first.

const vscode = require('vscode');
const core = require('../core');
const gh = require('../lib/gh');
const ssh = require('../lib/ssh');

/**
 * Make sure known_hosts has the host key of the server an alias reaches. github.com's keys come from its API (no
 * question needed); others are scanned and shown with a link to the published fingerprints before they are added.
 * ghToken lets the GitHub API call act as a login. Returns true when the key is known afterwards.
 */
async function trustHost(alias, server, { ghToken } = {}) {
  const { hostname, port } = await ssh.settingsOf(alias);
  if (!hostname) return false;
  if (await ssh.isKnownHost(hostname, port)) return true;
  if (server.host === 'github.com' && (await trustFromGitHub(hostname, port, ghToken))) return true;

  const scan = await ssh.scanHostKeys(hostname, port);
  if (scan.lines.length === 0) {
    vscode.window.showErrorMessage(`Couldn't read the host key of ${hostname}: ${scan.error || 'no answer'}`);
    return false;
  }
  for (;;) {
    const buttons = server.fingerprints ? ['Trust', 'Open published fingerprints'] : ['Trust'];
    const answer = await vscode.window.showWarningMessage(`Trust the SSH host key of ${core.knownHostName(hostname, port)}?`, {
      modal: true,
      detail: `ssh hasn't connected to this server before. Check that one of these fingerprints matches what ${server.name} `
        + `publishes before trusting it:\n\n${scan.fingerprints.join('\n')}`,
    }, ...buttons);
    if (answer === 'Open published fingerprints') {
      await vscode.env.openExternal(vscode.Uri.parse(server.fingerprints));
      continue;
    }
    if (answer !== 'Trust') return false;
    ssh.addKnownHosts(scan.lines);
    return true;
  }
}

/** Add github.com's host keys, read from api.github.com/meta over HTTPS; false when gh couldn't fetch them. */
async function trustFromGitHub(hostname, port, ghToken) {
  const args = ['api', 'meta', '--jq', '.ssh_keys[]'];
  const meta = ghToken ? await gh.withToken(ghToken, args) : await gh.run(args);
  const keys = meta.out.split('\n').filter(k => /^(ssh-\S+|ecdsa-\S+) \S+$/.test(k));
  if (keys.length === 0) return false;
  ssh.addKnownHosts(keys.map(k => `${core.knownHostName(hostname, port)} ${k}`));
  return true;
}

module.exports = { trustHost };
