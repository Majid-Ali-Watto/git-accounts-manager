'use strict';
// Step 2: the account's own SSH key and host alias, the server's host key, the public key on the account, a test.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../core');
const { run } = require('../lib/run');
const { readAliases } = require('../lib/sshConfig');
const { SSH_DIR, SSH_CONFIG } = require('../constants');
const { trustHost } = require('../actions/hostKeys');
const { inTerminal } = require('../ui/terminal');
const { title } = require('./steps');

/**
 * Returns the alias the account pushes through, or null when skipped or something failed (already reported).
 * upload(publicKeyFile) puts the key on the account and says whether it did; ghToken is for GitHub's API.
 */
async function setUpSsh(accounts, server, login, { upload, ghToken }) {
  const known = accounts.aliasFor({ host: server.host, login });
  if (known) return known;
  if (!core.isLogin(login)) { // it names a key file and an ssh config block
    vscode.window.showErrorMessage(`"${login}" doesn't look like a username, so no SSH key is made for it.`);
    return null;
  }
  const choice = await vscode.window.showQuickPick([
    { label: `$(key)  Create an SSH key for ${login}`, create: true,
      detail: 'Recommended: its own SSH host, so each repo pushes as the account it names' },
    { label: '$(debug-step-over)  Skip', detail: server.host === 'github.com'
      ? 'Push over HTTPS with gh\'s sign-in instead' : 'Use HTTPS, or an SSH host you set up yourself (then run "Test SSH hosts")' },
  ], { title: title(2, 'SSH key'), ignoreFocusOut: true });
  if (!choice?.create) return null;

  const alias = core.hostAlias(server, login);
  const key = path.join(SSH_DIR, core.keyName(server, login));
  if (!(await createKey(key, login, server))) return null;
  if (!(await addHost(alias, key, server, login))) return null;
  if (!(await trustHost(alias, server, { ghToken }))) {
    vscode.window.showWarningMessage(`ssh won't connect to ${alias} until its host key is trusted: run "Test SSH hosts" to do it later.`);
  }
  if (!(await upload(`${key}.pub`))) return null;
  return (await testKey(accounts, alias, key, server, login)) ? alias : null;
}

/** ssh-keygen in a terminal (it asks for the passphrase there); an existing key pair is reused, never replaced. */
async function createKey(key, login, server) {
  fs.mkdirSync(SSH_DIR, { recursive: true, mode: 0o700 });
  if (fs.existsSync(`${key}.pub`)) return true;
  if (fs.existsSync(key)) {
    vscode.window.showErrorMessage(`${key} exists without ${key}.pub. Move it away, or restore the .pub, and try again.`);
    return false;
  }
  vscode.window.showInformationMessage(
    'In the terminal, type a passphrase for the new key, twice. You type it when you push, unless your ssh-agent '
    + `remembers it. Empty means none: then anyone who copies the key file can push as ${login}.`);
  const type = server.keyType === 'rsa' ? ['-t', 'rsa', '-b', '4096'] : ['-t', 'ed25519'];
  const made = await inTerminal(`SSH key for ${login}`, 'ssh-keygen',
    [...type, '-C', `${login}@${server.host} (${os.hostname()})`, '-f', key], async () => fs.existsSync(`${key}.pub`));
  if (!made) vscode.window.showWarningMessage('The SSH key wasn\'t created.');
  return made;
}

/** Add the alias's Host block to ~/.ssh/config, after showing it; true when it is there. */
async function addHost(alias, key, server, login) {
  if (readAliases().some(h => h.alias === alias)) return true; // from an earlier try, maybe in an included file
  const config = fs.existsSync(SSH_CONFIG) ? fs.readFileSync(SSH_CONFIG, 'utf8') : '';
  const block = core.serverHostBlock(server, login, `~/.ssh/${path.basename(key)}`);
  const yes = await vscode.window.showInformationMessage(`Add SSH host ${alias} to ~/.ssh/config?`,
    { modal: true, detail: block }, 'Add');
  if (!yes) return false;
  fs.writeFileSync(SSH_CONFIG, core.insertHostBlock(config, block), { mode: 0o600 });
  return true;
}

/** Test the alias; a key with a passphrase is first added to the ssh-agent, in a terminal. */
async function testKey(accounts, alias, key, server, login) {
  let [result] = await accounts.testHosts([alias]);
  if (!result.ok && /permission denied/i.test(result.error)) {
    const add = await vscode.window.showInformationMessage(
      `${server.name} didn't take the key yet. If it has a passphrase, add it to your ssh-agent (once per session).`,
      'Add to ssh-agent');
    if (add) {
      const fingerprint = (await run('ssh-keygen', ['-lf', `${key}.pub`])).out.split(' ')[1];
      await inTerminal('ssh-add', 'ssh-add', [key],
        async () => Boolean(fingerprint) && (await run('ssh-add', ['-l'])).out.includes(fingerprint));
      [result] = await accounts.testHosts([alias]);
    }
  }
  if (result.ok && (!result.greeted || core.same(result.greeted, login))) {
    if (!result.greeted) await accounts.remember(alias, login); // the server doesn't say who: use the name given
    return true;
  }
  vscode.window.showWarningMessage(result.greeted
    ? `${server.name} signs this key in as ${result.greeted}, not ${login}.`
    : `SSH host ${alias} isn't working yet: ${result.error}. Try "Test SSH hosts" later.`);
  return false;
}

module.exports = { setUpSsh };
