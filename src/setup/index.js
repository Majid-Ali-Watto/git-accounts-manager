'use strict';
// "Add an account": the server, the account (a gh sign-in on GitHub), an SSH key and host alias of its own, a commit
// identity, and the open repo. Passwords and passphrases never pass through here: gh signs in in a terminal, ssh-keygen
// and ssh-add ask there. A GitHub account's gh token is read (`gh auth token`) only to hand it to a gh child process, so
// gh acts as that account without switching; it is never stored, logged or shown.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const { run } = require('../lib/run');
const { setProject } = require('../actions/project');
const { STEPS } = require('./steps');
const { pickServer } = require('./server');
const { signIn } = require('./signIn');
const { askLogin } = require('./login');
const { setUpSsh } = require('./sshKey');
const { setUpIdentity } = require('./identity');

const { t } = core;

async function addAccount(accounts) {
  const server = await pickServer(accounts);
  if (!server) return;
  const added = core.isGitHub(server) ? await addGitHub(accounts, server) : await addOther(accounts, server);
  if (added) await finish(accounts, server, added);
}

/** GitHub: sign in with gh, which also uploads the key and reads the profile. An Enterprise server works without gh too. */
async function addGitHub(accounts, server) {
  if ((await run('gh', ['--version'])).missing) {
    const install = t('Install {0}', 'gh');
    const without = t('Continue without it');
    const answer = await vscode.window.showErrorMessage(t('Adding a GitHub account uses the GitHub CLI (gh), and it isn\'t installed.'),
      ...(server.selfHosted ? [install, without] : [install]));
    if (answer === without) return addOther(accounts, server);
    if (answer) vscode.env.openExternal(vscode.Uri.parse('https://cli.github.com'));
    return null;
  }
  await accounts.readGh(true);
  const login = await signIn(accounts, server);
  if (!login) return null;
  const account = { host: server.host, login };
  return { account, alias: await setUpSsh(accounts, server, account), done: [t('signed in to gh')] };
}

/** Other servers: the username, then the key is added by hand on the server's page. */
async function addOther(accounts, server) {
  const answer = await askLogin(server);
  if (!answer) return null;
  const account = { host: server.host, login: answer.login };
  return { account, alias: await setUpSsh(accounts, server, account, answer.org), done: [] };
}

/** Step 3 and 4: the commit identity, then offer the account to the open repo when it is on the same server. */
async function finish(accounts, server, { account, alias, done }) {
  const identity = await setUpIdentity(accounts, account, server);
  await accounts.refresh({ gh: true });
  if (alias) done.push(t('pushes through SSH host {0}', alias));
  if (identity) done.push(t('commits as {0}', core.identityText(identity)));
  const label = accounts.label(account);
  const example = `git@${alias}:${server.kind === 'azure' ? 'v3/org/project/repo' : 'owner/repo.git'}`;
  const ready = [done.length ? t('{0} is ready: {1}.', label, done.join(', ')) : t('{0} is ready.', label),
    alias && t('Clone its repos as {0}, or with "Clone a repository as…".', example)].filter(Boolean).join(' ');
  const repoServer = accounts.state?.server;
  if (!accounts.repo || (repoServer && !core.same(repoServer.host, account.host))) return void vscode.window.showInformationMessage(ready);
  const repo = path.basename(accounts.repo.root);
  const use = await vscode.window.showInformationMessage(ready,
    { modal: true, detail: t('Step {0}/{0}: use {1} for {2}?', STEPS, label, repo) }, t('Use it for {0}', repo));
  if (use) await setProject(accounts, account);
}

module.exports = { addAccount };
