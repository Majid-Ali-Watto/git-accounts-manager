'use strict';
// "Add an account": the server, the account (a gh sign-in on github.com), an SSH key and host alias of its own, a
// commit identity, and the open repo. Passwords and passphrases never pass through here: gh signs in in a terminal,
// ssh-keygen and ssh-add ask there. A github.com login's gh token is read (`gh auth token`) only to hand it to a gh
// child process as GH_TOKEN, so gh acts as that login without switching accounts; it is never stored, logged or shown.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const gh = require('../lib/gh');
const { run } = require('../lib/run');
const { setProject } = require('../actions/project');
const { STEPS } = require('./steps');
const { pickServer } = require('./server');
const { signIn } = require('./signIn');
const { askLogin } = require('./login');
const { setUpSsh } = require('./sshKey');
const { uploadToGitHub, uploadByHand } = require('./upload');
const { setUpIdentity } = require('./identity');

async function addAccount(accounts) {
  const server = await pickServer(accounts);
  if (!server) return;
  const added = server.host === 'github.com' ? await addGitHub(accounts, server) : await addOther(accounts, server);
  if (added) await finish(accounts, server, added);
}

/** github.com: sign in with gh, which also uploads the key and reads the profile. */
async function addGitHub(accounts, server) {
  if ((await run('gh', ['--version'])).missing) {
    const install = await vscode.window.showErrorMessage(
      'Adding a GitHub account uses the GitHub CLI (gh), and it isn\'t installed.', 'Install gh');
    if (install) vscode.env.openExternal(vscode.Uri.parse('https://cli.github.com'));
    return null;
  }
  await accounts.readGh(true);
  const login = await signIn(accounts);
  if (!login) return null;
  const alias = await setUpSsh(accounts, server, login, {
    ghToken: await gh.token(login), upload: publicKey => uploadToGitHub(accounts, login, publicKey),
  });
  return { account: { host: server.host, login }, alias, done: ['signed in to gh'] };
}

/** Other servers: the username, then the key is added by hand on the server's page. */
async function addOther(accounts, server) {
  const answer = await askLogin(server);
  if (!answer) return null;
  const alias = await setUpSsh(accounts, server, answer.login, { upload: publicKey => uploadByHand(server, publicKey, answer.org) });
  return { account: { host: server.host, login: answer.login }, alias, done: [] };
}

/** Step 3 and 4: the commit identity, then offer the account to the open repo when it is on the same server. */
async function finish(accounts, server, { account, alias, done }) {
  const identity = await setUpIdentity(accounts, account, server);
  await accounts.refresh({ gh: true });
  if (alias) done.push(`pushes through SSH host ${alias}`);
  if (identity) done.push(`commits as ${identity.name} <${identity.email}>`);
  const label = accounts.label(account);
  const example = server.kind === 'azure' ? 'v3/org/project/repo' : 'owner/repo.git';
  const clone = alias ? ` Clone its repos as git@${alias}:${example}, or with "Clone a repository as…".` : '';
  const ready = `${label} is ready${done.length ? `: ${done.join(', ')}` : ''}.${clone}`;
  const repoServer = accounts.state?.server;
  if (!accounts.repo || (repoServer && !core.same(repoServer.host, account.host))) return void vscode.window.showInformationMessage(ready);
  const repo = path.basename(accounts.repo.root);
  const use = await vscode.window.showInformationMessage(ready,
    { modal: true, detail: `Step 4/${STEPS}: use ${label} for ${repo}?` }, `Use it for ${repo}`);
  if (use) await setProject(accounts, account);
}

module.exports = { addAccount };
