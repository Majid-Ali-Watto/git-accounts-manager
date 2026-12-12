'use strict';
// ssh commands: testing a host alias, its effective settings, its public key, and host keys for known_hosts.

const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../core');
const { run, firstLine } = require('./run');
const { KNOWN_HOSTS } = require('../constants');

/** `ssh -T` through an alias, read with the server's greeting, as {ok, login, error}; never asks for a passphrase. */
async function probe(alias, server) {
  const r = await run('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', `git@${alias}`]);
  const { ok, login } = core.parseGreeting(server, `${r.err}\n${r.out}`);
  return { ok, login, error: ok ? '' : r.missing ? 'ssh is not installed' : firstLine(r.err) };
}

/** The settings ssh uses for an alias (`ssh -G`): {hostname, port, identityFiles}. */
async function settingsOf(alias) {
  return core.parseSshG((await run('ssh', ['-G', alias])).out);
}

/** The .pub file of the first key ssh offers through an alias that has one, or null. */
async function publicKeyOf(alias) {
  for (const file of (await settingsOf(alias)).identityFiles) {
    const pub = `${file.replace(/^~(?=\/)/, os.homedir())}.pub`;
    if (fs.existsSync(pub)) return pub;
  }
  return null;
}

/** Whether known_hosts has a key for a host and port. */
async function isKnownHost(hostname, port) {
  return (await run('ssh-keygen', ['-F', core.knownHostName(hostname, port), '-f', KNOWN_HOSTS])).ok;
}

/** A server's host keys from ssh-keyscan, as {lines (known_hosts lines), fingerprints (SHA256 ones)}. */
async function scanHostKeys(hostname, port) {
  const scan = await run('ssh-keyscan', ['-T', '5', '-p', String(port), hostname]);
  const lines = scan.out.split('\n').filter(line => line && !line.startsWith('#'));
  if (lines.length === 0) return { lines, fingerprints: [], error: firstLine(scan.err) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-accounts-manager-'));
  try {
    const file = path.join(dir, 'keys');
    fs.writeFileSync(file, `${lines.join('\n')}\n`);
    const fingerprints = (await run('ssh-keygen', ['-lf', file])).out.split('\n').filter(Boolean)
      .map(line => line.split(' ')).map(([, hash, , type]) => `${(type ?? '').replace(/[()]/g, '')} ${hash}`.trim());
    return { lines, fingerprints };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Append known_hosts lines (created with mode 600 when missing). */
function addKnownHosts(lines) {
  const text = fs.existsSync(KNOWN_HOSTS) ? fs.readFileSync(KNOWN_HOSTS, 'utf8') : '';
  fs.mkdirSync(path.dirname(KNOWN_HOSTS), { recursive: true, mode: 0o700 });
  fs.writeFileSync(KNOWN_HOSTS, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`, { mode: 0o600 });
}

module.exports = { probe, settingsOf, publicKeyOf, isKnownHost, scanHostKeys, addKnownHosts };
