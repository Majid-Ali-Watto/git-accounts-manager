'use strict';
// "Add a GitHub account": sign in to gh, an SSH key and host alias of its own, a commit identity, and the open repo.
// Secrets never pass through here: gh signs in in a terminal, ssh-keygen and ssh-add ask for the passphrase there.

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const parse = require('./lib/parse');
const { run, firstLine } = require('./lib/run');

const SSH_DIR = path.join(os.homedir(), '.ssh');
const SSH_CONFIG = path.join(SSH_DIR, 'config');
const KNOWN_HOSTS = path.join(SSH_DIR, 'known_hosts');
const KEY_SCOPE = 'admin:public_key'; // lets gh add the SSH key to the account
const STEPS = 4;
const title = (n, what) => `Add a GitHub account (${n}/${STEPS}): ${what}`;

async function addAccount(accounts) {
  if ((await run('gh', ['--version'])).missing) {
    const install = await vscode.window.showErrorMessage(
      'Adding an account uses the GitHub CLI (gh), and it isn\'t installed.', 'Install gh');
    if (install) vscode.env.openExternal(vscode.Uri.parse('https://cli.github.com'));
    return;
  }
  await accounts.readGh(true);
  const login = await signIn(accounts);
  if (!login) return;
  const alias = await setUpSsh(accounts, login);
  const identity = await setUpIdentity(accounts, login);
  await accounts.refresh({ gh: true });
  const done = [`signed in to gh`];
  if (alias) done.push(`pushes through SSH host ${alias}`);
  if (identity) done.push(`commits as ${identity.name} <${identity.email}>`);
  const clone = alias ? ` Clone its repos as git@${alias}:owner/repo.git.` : '';
  if (accounts.repo) {
    const repo = path.basename(accounts.repo.root);
    const use = await vscode.window.showInformationMessage(
      `${login} is ready: ${done.join(', ')}.${clone}`, { modal: true, detail: `Step 4/${STEPS}: use ${login} for ${repo}?` },
      `Use it for ${repo}`);
    if (use) await accounts.setProject(login);
  } else {
    vscode.window.showInformationMessage(`${login} is ready: ${done.join(', ')}.${clone}`);
  }
}

/** Step 1: an account gh is signed in to, or a new sign-in in a terminal. */
async function signIn(accounts) {
  const signedIn = accounts.gh.accounts.filter(a => a.ok);
  if (signedIn.length) {
    const pick = await vscode.window.showQuickPick([
      ...signedIn.map(a => ({ label: `$(account)  ${a.login}`, login: a.login, detail: state(accounts, a.login) })),
      { label: '$(sign-in)  Sign in another account', detail: 'In the browser, through gh' },
    ], { title: title(1, 'account'), placeHolder: 'Set up an account gh knows, or sign in a new one', ignoreFocusOut: true });
    if (!pick) return null;
    if (pick.login) return pick.login;
  }
  const before = new Set(signedIn.map(a => a.login.toLowerCase()));
  vscode.window.showInformationMessage(
    'In the terminal, press Enter to open GitHub and enter the code shown. Sign in as the account you are adding: '
    + 'if the browser is signed in to another one, use a private window.');
  const added = () => accounts.gh.accounts.find(a => a.ok && !before.has(a.login.toLowerCase()));
  const ok = await inTerminal('Sign in to GitHub', 'gh',
    ['auth', 'login', '--hostname', 'github.com', '--web', '--git-protocol', 'https', '--scopes', KEY_SCOPE],
    async () => (await accounts.readGh(true), Boolean(added())));
  if (!ok) {
    vscode.window.showWarningMessage('No new account was signed in. To set up one gh already knows, run "Add a GitHub account" again and pick it.');
    return null;
  }
  return added().login;
}

/** Step 2: the login's own key and host alias, its public key on GitHub, and a test. Returns the alias or null. */
async function setUpSsh(accounts, login) {
  const known = Object.entries(accounts.logins).find(([, l]) => parse.same(l, login));
  if (known) return known[0];
  const choice = await vscode.window.showQuickPick([
    { label: `$(key)  Create an SSH key for ${login}`, create: true,
      detail: 'Recommended: its own SSH host, so each repo pushes as the account it names' },
    { label: '$(debug-step-over)  Skip', detail: 'Push over HTTPS with gh\'s sign-in instead' },
  ], { title: title(2, 'SSH key'), ignoreFocusOut: true });
  if (!choice?.create) return null;

  const alias = parse.hostAlias(login);
  const key = path.join(SSH_DIR, parse.keyName(login));
  fs.mkdirSync(SSH_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(`${key}.pub`)) {
    if (fs.existsSync(key)) {
      vscode.window.showErrorMessage(`${key} exists without ${key}.pub. Move it away, or restore the .pub, and try again.`);
      return null;
    }
    vscode.window.showInformationMessage(
      'In the terminal, type a passphrase for the new key, twice. You type it when you push, unless your ssh-agent '
      + `remembers it. Empty means none: then anyone who copies the key file can push as ${login}.`);
    const made = await inTerminal(`SSH key for ${login}`, 'ssh-keygen',
      ['-t', 'ed25519', '-C', `${login}@github (${os.hostname()})`, '-f', key], async () => fs.existsSync(`${key}.pub`));
    if (!made) {
      vscode.window.showWarningMessage('The SSH key wasn\'t created.');
      return null;
    }
  }
  if (!(await addHost(alias, key, login))) return null;
  const token = await tokenOf(login);
  await trustGitHub(token);
  if (!(await uploadKey(accounts, login, `${key}.pub`, token))) return null;
  return (await testKey(accounts, alias, key, login)) ? alias : null;
}

async function addHost(alias, key, login) {
  const config = fs.existsSync(SSH_CONFIG) ? fs.readFileSync(SSH_CONFIG, 'utf8') : '';
  if (parse.sshHosts(config).some(h => h.alias === alias)) return true; // from an earlier try
  const block = parse.hostBlock(alias, `~/.ssh/${path.basename(key)}`, login);
  const yes = await vscode.window.showInformationMessage(`Add SSH host ${alias} to ~/.ssh/config?`,
    { modal: true, detail: block }, 'Add');
  if (!yes) return false;
  fs.writeFileSync(SSH_CONFIG, parse.insertHostBlock(config, block), { mode: 0o600 });
  return true;
}

/** Add GitHub's host keys, read from its API over HTTPS, to known_hosts when they are missing. */
async function trustGitHub(token) {
  const hosts = [];
  for (const host of ['github.com', '[ssh.github.com]:443']) {
    if (!(await run('ssh-keygen', ['-F', host, '-f', KNOWN_HOSTS])).ok) hosts.push(host);
  }
  if (hosts.length === 0) return;
  const meta = await run('gh', ['api', 'meta', '--jq', '.ssh_keys[]'], undefined, { env: { GH_TOKEN: token } });
  const keys = meta.out.split('\n').filter(k => /^ssh-\S+ \S+$|^ecdsa-\S+ \S+$/.test(k));
  if (keys.length === 0) return;
  const lines = hosts.flatMap(host => keys.map(k => `${host} ${k}`)).join('\n');
  const text = fs.existsSync(KNOWN_HOSTS) ? fs.readFileSync(KNOWN_HOSTS, 'utf8') : '';
  fs.writeFileSync(KNOWN_HOSTS, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${lines}\n`, { mode: 0o600 });
}

async function tokenOf(login) {
  return (await run('gh', ['auth', 'token', '--hostname', 'github.com', '--user', login])).out.trim();
}

/** Put the public key on the account, first asking gh for the permission to when its sign-in lacks it. */
async function uploadKey(accounts, login, publicKey, token) {
  const account = () => accounts.gh.accounts.find(a => parse.same(a.login, login));
  if (!account()?.scopes.includes(KEY_SCOPE)) {
    if (!parse.same(accounts.gh.active, login)) { // gh refreshes the active account only
      await run('gh', ['auth', 'switch', '--hostname', 'github.com', '--user', login]);
    }
    vscode.window.showInformationMessage(
      `gh needs permission to add SSH keys to ${login}: in the terminal, press Enter and approve it in the browser.`);
    const granted = await inTerminal('Allow gh to add SSH keys', 'gh',
      ['auth', 'refresh', '--hostname', 'github.com', '--scopes', KEY_SCOPE],
      async () => (await accounts.readGh(true), Boolean(account()?.scopes.includes(KEY_SCOPE))));
    if (!granted) {
      vscode.window.showWarningMessage(`Without that permission, add ${publicKey} at github.com/settings/keys yourself.`);
      return false;
    }
    token = await tokenOf(login);
  }
  const r = await run('gh', ['ssh-key', 'add', publicKey, '--title', `${os.hostname()} (GitHub Accounts)`], undefined,
    { env: { GH_TOKEN: token } });
  if (r.ok || /already (in use|exists)/i.test(r.err)) return true;
  vscode.window.showErrorMessage(`gh ssh-key add: ${firstLine(r.err)}`);
  return false;
}

/** ssh -T through the alias; a key with a passphrase is first added to the ssh-agent, in a terminal. */
async function testKey(accounts, alias, key, login) {
  let result = await accounts.probe(alias);
  if (!result.login && /permission denied/i.test(result.error)) {
    const add = await vscode.window.showInformationMessage(
      `GitHub didn't get the key yet: if it has a passphrase, add it to your ssh-agent (once per session).`,
      'Add to ssh-agent');
    if (add) {
      const fingerprint = (await run('ssh-keygen', ['-lf', `${key}.pub`])).out.split(' ')[1];
      await inTerminal('ssh-add', 'ssh-add', [key],
        async () => Boolean(fingerprint) && (await run('ssh-add', ['-l'])).out.includes(fingerprint));
      result = await accounts.probe(alias);
    }
  }
  if (result.login && parse.same(result.login, login)) {
    await accounts.remember(alias, result.login);
    return true;
  }
  vscode.window.showWarningMessage(result.login
    ? `GitHub signs this key in as ${result.login}, not ${login}.`
    : `SSH host ${alias} isn't working yet: ${result.error}. Try "Test SSH hosts" later.`);
  return false;
}

/** Step 3: commit name and email for the login, suggested from its GitHub profile. */
async function setUpIdentity(accounts, login) {
  const saved = parse.identityOf(accounts.identities, login);
  if (saved?.name && saved?.email) return saved;
  const user = await run('gh', ['api', 'user'], undefined, { env: { GH_TOKEN: await tokenOf(login) } });
  let profile = {};
  try {
    profile = JSON.parse(user.out);
  } catch {
    // offline: suggest the login, ask for the email
  }
  const name = await vscode.window.showInputBox({
    title: title(3, 'commit name'), prompt: 'Shown as the author of your commits',
    value: saved?.name ?? profile.name ?? login, ignoreFocusOut: true, validateInput: v => (v.trim() ? null : 'A name'),
  });
  if (name === undefined) return null;
  const emails = [];
  if (profile.id) {
    emails.push({ label: parse.noreplyEmail(profile.id, profile.login ?? login), description: 'private · recommended',
      detail: `GitHub links the commits to ${login} without showing your address` });
  }
  if (profile.email) emails.push({ label: profile.email, description: 'public email on your profile' });
  emails.push({ label: '$(edit)  Another address…', other: true });
  const pick = await vscode.window.showQuickPick(emails, { title: title(3, 'commit email'), ignoreFocusOut: true });
  if (!pick) return null;
  const email = pick.other
    ? await vscode.window.showInputBox({ title: title(3, 'commit email'), ignoreFocusOut: true,
      prompt: 'An address on your GitHub account, so GitHub links the commits to it',
      validateInput: v => (/^[^\s@]+@[^\s@]+$/.test(v) ? null : 'An email address') })
    : pick.label;
  if (!email) return null;
  const identity = { name: name.trim(), email };
  await accounts.saveIdentity(login, identity);
  return identity;
}

function state(accounts, login) {
  const alias = Object.entries(accounts.logins).find(([, l]) => parse.same(l, login))?.[0];
  const identity = parse.identityOf(accounts.identities, login);
  return [alias ? `$(check) SSH host ${alias}` : '$(circle-large-outline) no SSH key',
    identity ? `$(check) ${identity.email}` : '$(circle-large-outline) no commit email'].join('   ');
}

/**
 * Run an interactive program in a terminal and wait until done() says it did its job (then close it), or it
 * exits or is closed without that. done is polled, since the terminal tells nothing else.
 */
function inTerminal(name, cmd, args, done, timeoutMs = 15 * 60_000) {
  return new Promise(resolve => {
    const terminal = vscode.window.createTerminal({ name, shellPath: cmd, shellArgs: args });
    terminal.show();
    const started = Date.now();
    let finished = false;
    let busy = false;
    const finish = ok => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      closed.dispose();
      if (ok) terminal.dispose();
      resolve(ok);
    };
    const closed = vscode.window.onDidCloseTerminal(t => t === terminal && done().then(finish, () => finish(false)));
    const timer = setInterval(async () => {
      if (busy || finished) return;
      busy = true;
      try {
        if (await done()) finish(true);
        else if (terminal.exitStatus || Date.now() - started > timeoutMs) finish(false);
      } catch {
        finish(false);
      } finally {
        busy = false;
      }
    }, 2000);
  });
}

module.exports = { addAccount };
