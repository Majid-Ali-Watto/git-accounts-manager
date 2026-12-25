'use strict';
// ssh commands: testing a host alias, its effective settings, its public key, and host keys for known_hosts.

const crypto = require('crypto');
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
  return { ok, login, error: ok ? '' : r.missing ? core.t('ssh is not installed') : firstLine(r.err) };
}

/** The settings ssh uses for an alias (`ssh -G`): {hostname, port, identityFiles}. */
async function settingsOf(alias) {
  return core.parseSshG((await run('ssh', ['-G', alias])).out);
}

const homePath = file => file.replace(/^~(?=[\\/])/, os.homedir());

/**
 * A hash of the settings and keys an alias signs in with, which changes when it may sign in as someone else; null
 * when ssh can't say. Uses the .pub files, or a private key's size and date when it has none (it is never read).
 */
async function keyStamp(alias) {
  const r = await run('ssh', ['-G', alias]);
  if (!r.ok) return null;
  const keys = core.parseSshG(r.out).identityFiles.map(homePath).map(file => {
    try {
      return fs.readFileSync(`${file}.pub`, 'utf8');
    } catch {
      const stat = fs.statSync(file, { throwIfNoEntry: false });
      return stat ? `${stat.size} ${stat.mtimeMs}` : '';
    }
  });
  return crypto.createHash('sha256').update(JSON.stringify([core.sshKeyLines(r.out), keys])).digest('hex');
}

/** The .pub file of the first key ssh offers through an alias that has one, or null. */
async function publicKeyOf(alias) {
  for (const file of (await settingsOf(alias)).identityFiles) {
    const pub = `${homePath(file)}.pub`;
    if (fs.existsSync(pub)) return pub;
  }
  return null;
}

/**
 * A key's {type, days (since its files were made or changed), passphrase (true, false, or null when unknown)}.
 * ssh-keygen tells whether it has one, by opening the private key with an empty passphrase.
 */
async function keyInfo(publicKey) {
  const key = publicKey.replace(/\.pub$/, '');
  const [listed, opened] = await Promise.all([run('ssh-keygen', ['-lf', publicKey]),
    fs.existsSync(key) ? run('ssh-keygen', ['-y', '-P', '', '-f', key]) : null]);
  return {
    type: /\(([^)]+)\)\s*$/.exec(listed.out)?.[1] ?? '',
    days: Math.floor((Date.now() - fs.statSync(publicKey).mtimeMs) / 86_400_000),
    passphrase: opened?.ok ? false : /passphrase/i.test(opened?.err ?? '') ? true : null,
  };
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

module.exports = { homePath, probe, settingsOf, keyStamp, keyInfo, publicKeyOf, isKnownHost, scanHostKeys, addKnownHosts };
