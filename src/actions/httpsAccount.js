'use strict';
// Asking git's credential helper which account it signs in as over HTTPS. Only on request: some helpers ask the user
// to unlock a keychain. The answer has a password or token in it, which is dropped here.

const vscode = require('vscode');
const core = require('../core');
const { run } = require('../lib/run');

const { t } = core;
const NEVER_ASK = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' };

async function checkHttps(accounts) {
  const { state, repo } = accounts;
  const { https, server } = state;
  if (!https.helpers.length) {
    return void vscode.window.showInformationMessage(
      t('git has no credential helper for {0}, so whoever signs in when it pushes is used. Set the project\'s account to push over SSH instead.', server.host));
  }
  const r = await run('git', ['credential', 'fill'], repo.root, { env: NEVER_ASK, input: `url=${core.displayRemote(repo.remote)}\n\n` });
  const answer = /^username=(.*)$/m.exec(r.out)?.[1];
  let login = answer ? core.loginOf(answer) : null;
  if (!login) {
    login = await vscode.window.showInputBox({
      title: t('Account behind {0} on {1}', https.helpers.join(', '), server.host),
      prompt: answer ? t('It signs in with a token that doesn\'t say whose it is. Whose is it?') : t('It has no sign-in saved, or needs you to unlock it. Which account does it use?'),
      validateInput: v => (core.isLogin(v.trim()) ? null : t('Letters, digits, ".", "_" or "-"')),
    });
    if (!login) return;
  }
  await accounts.rememberHttps(https.key, login.trim());
  await accounts.refresh();
  vscode.window.showInformationMessage(t('HTTPS pushes to {0} use {1}', server.host, login.trim()));
}

module.exports = { checkHttps };
