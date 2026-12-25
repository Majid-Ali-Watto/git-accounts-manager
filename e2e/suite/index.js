'use strict';
// Runs inside VS Code. Only what the stand-in of test/ can't show: activation, the manifest, real views, file watchers
// and settings, and git itself obeying the guard on this system.

const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const vscode = require('vscode');

const workspace = vscode.workspace.workspaceFolders[0].uri.fsPath.replace(/^[a-z]:/, drive => drive.toUpperCase()); // as git writes it
const at = (...parts) => path.join(workspace, ...parts);
const git = (...args) => spawnSync('git', args, { cwd: at('one'), encoding: 'utf8' });
const me = { host: 'github.com', login: 'me' };

async function until(done, what) {
  for (let i = 0; i < 200; i++) {
    if (await done()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.fail(`timed out: ${what}`);
}

/** Actions show messages that nobody answers here; run one until its effect shows. */
const start = (command, node) => { vscode.commands.executeCommand(`gitAccountsManager.${command}`, node); };

const steps = {
  async 'it activates, and every command in the manifest is registered'(state) {
    const extension = vscode.extensions.getExtension('majid-ali-watto.git-accounts-manager');
    state.api = await extension.activate();
    assert.ok(state.api.accounts);
    const { contributes } = extension.packageJSON;
    assert.equal(contributes.commands.find(c => c.command === 'gitAccountsManager.refresh').title, 'Refresh'); // package.nls.json is read
    const commands = await vscode.commands.getCommands(true);
    for (const { command } of contributes.commands) assert.ok(commands.includes(command), command);
    for (const { id } of Object.values(contributes.views).flat()) assert.ok(commands.includes(`${id}.focus`), id);
  },
  async 'the repo of the open file is shown, in the status bar and the views'({ api: { accounts, repoView, reposView } }) {
    await accounts.testHosts();
    for (const name of ['me', 'work']) await accounts.remember(`gh-${name}`, name);
    await vscode.window.showTextDocument(vscode.Uri.file(at('one', 'readme.txt')));
    await until(() => accounts.repo?.root === at('one'), 'the open file\'s repo').catch(error => assert.fail(`${error.message}: ${accounts.repo?.root}, not ${at('one')}`));
    await accounts.update();
    assert.equal(accounts.state.account?.login, 'work');
    assert.equal(accounts.state.problems[0], 'This project uses me, origin pushes as work');
    await vscode.commands.executeCommand('gitAccountsManager.repo.focus');
    assert.ok((await repoView.getChildren()).length > 2);
    reposView.refresh();
    assert.deepEqual((await reposView.getChildren()).map(n => n.root), [at('one'), at('two')]);
  },
  async 'Fix this repo changes the remote and the identity'({ api: { accounts } }) {
    start('fixRepo');
    await until(() => git('remote', 'get-url', 'origin').stdout.trim() === 'git@gh-me:o/one.git', 'the remote to change');
    await until(() => git('config', '--local', 'user.email').stdout.trim() === 'me@x.example', 'the identity to change');
    await until(() => accounts.state.problems.length === 0, 'no problems');
  },
  async 'a change made in a terminal is noticed'({ api: { accounts } }) {
    git('config', 'user.email', 'other@x.example');
    await until(() => accounts.state.problems.length === 1, 'the watcher to see git\'s config');
    git('config', 'user.email', 'me@x.example');
    await until(() => accounts.state.problems.length === 0, 'the watcher to see it again');
  },
  async 'the guard works with this system\'s git'({ api: { accounts } }) {
    start('guard', { root: at('one') });
    const expected = () => git('config', '--get-regexp', '^git-accounts-manager').stdout; // written after the hooks
    await until(() => /wrongssh gh-work work/.test(expected()), 'the guard').catch(error => assert.fail(`${error.message}: ${expected()}`));
    const commit = who => git('-c', `user.email=${who}`, 'commit', '-q', '--allow-empty', '-m', 'x');
    const right = commit('me@x.example');
    assert.equal(right.status, 0, right.stderr);
    const wrong = commit('w@x.example');
    assert.notEqual(wrong.status, 0);
    assert.match(wrong.stderr, /this commit would use w@x\.example, not me@x\.example/);
    const push = url => git('hook', 'run', 'pre-push', '--', 'origin', url); // a real push connects before it runs the hook
    assert.equal(push('git@gh-me:o/one.git').status, 0);
    const pushed = push('git@gh-work:o/one.git');
    assert.equal(pushed.status, 1);
    assert.match(pushed.stderr, /signs in as work/);
    await accounts.update();
    assert.deepEqual(accounts.state.problems, []);
  },
  async 'settings change what is shown'({ api: { accounts } }) {
    fs.rmSync(at('two', '.git-account'));
    const settings = vscode.workspace.getConfiguration('gitAccountsManager');
    await settings.update('folderAccounts', { [at('two')]: 'work' }, vscode.ConfigurationTarget.Global);
    const two = await accounts.forRepo(at('two'));
    assert.deepEqual([two.state.want.login, two.state.want.host], ['work', me.host]);
  },
};

exports.run = async () => {
  console.log('suite started');
  const state = {};
  for (const [name, step] of Object.entries(steps)) {
    try {
      await step(state);
      console.log(`✔ ${name}`);
    } catch (error) {
      console.log(`✖ ${name}`);
      throw error;
    }
  }
};
