'use strict';
// The state and actions together, with a stand-in for vscode, and scripts in place of gh and ssh.

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gag-accounts-')));
const at = (...parts) => path.join(home, ...parts);
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text, { mode });
};
// gh keeps its active account in a file; ssh signs in as the account named in the alias's key, when there is one
write('bin/gh', `#!/bin/sh
echo "$2" >> "$HOME/gh.log"
case "$2" in
  status) sleep "$(cat "$HOME/gh-delay")"; active=$(cat "$HOME/gh-active"); echo github.com
    for a in me work; do echo "  ✓ Logged in to github.com account $a (keyring)"
      [ $a = "$active" ] && echo "  - Active account: true" || echo "  - Active account: false"; done ;;
  switch) echo "$6" > "$HOME/gh-active" ;;
esac
`, 0o755);
write('bin/ssh', `#!/bin/sh
if [ "$1" = -G ]; then printf 'hostname github.com\\nport 22\\nidentityfile ~/.ssh/%s\\n' "$2"; exit; fi
for last; do :; done
login=$(cat "$HOME/.ssh/\${last#git@}.pub" 2>/dev/null) || { echo 'git@github.com: Permission denied (publickey).' >&2; exit 255; }
echo "Hi $login! You've successfully authenticated, but GitHub does not provide shell access." >&2; exit 1
`, 0o755);
write('.ssh/config', 'Host gh-me\n  HostName github.com\nHost gh-work\n  HostName github.com\n');
write('.ssh/gh-me.pub', 'me');
write('.ssh/gh-work.pub', 'work');
write('gh-active', 'me\n');
write('gh-delay', '0');
Object.assign(process.env, { HOME: home, PATH: `${at('bin')}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
delete process.env.GH_TOKEN;

const { vscode, messages, settings, folders, stub } = require('./vscodeStub');
const { Accounts } = require('../src/accounts');
const { RepoView } = require('../src/ui/repoView');
const { applyAccount } = require('../src/actions/apply');
const { setProject } = require('../src/actions/project');
const { removeAccount } = require('../src/actions/removeAccount');
const core = require('../src/core');

const skip = process.platform === 'win32' && 'needs sh scripts';
const git = (repo, ...args) => execFileSync('git', args, { cwd: at(repo), encoding: 'utf8' }).trim();
const calls = what => fs.readFileSync(at('gh.log'), 'utf8').split('\n').filter(line => line === what).length;
const me = { host: 'github.com', login: 'me' };
const work = { host: 'github.com', login: 'work' };

/** Accounts for a new repo with an origin, with every host tested. */
async function open(name, origin, { tested = true } = {}) {
  fs.mkdirSync(at(name), { recursive: true });
  git(name, 'init', '-q');
  git(name, 'remote', 'add', 'origin', origin);
  git(name, 'config', 'user.name', 'Me');
  git(name, 'config', 'user.email', 'me@x.example');
  folders.splice(0, folders.length, { uri: vscode.Uri.file(at(name)) });
  vscode.window.activeTextEditor = undefined;
  Object.assign(settings, { identities: { 'github.com/me': { name: 'Me', email: 'me@x.example' }, 'github.com/work': { name: 'W', email: 'w@x.example' } } });
  fs.writeFileSync(at('gh-active'), 'me\n');
  fs.writeFileSync(at('gh.log'), '');
  messages.length = 0;
  stub.answer = () => undefined;
  const state = {};
  const accounts = new Accounts({ globalState: { get: (k, d) => state[k] ?? d, update: async (k, v) => { state[k] = v; } } });
  if (tested) {
    await accounts.testHosts();
    accounts.checkHosts = false;
    await accounts.refresh({ gh: true });
  }
  return accounts;
}
const settle = async done => {
  for (let i = 0; i < 100 && !done(); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(done(), 'timed out');
};

test('accounts with real git repos', { skip }, async t => {
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));

  await t.test('the repo shows before gh answers, and overlapping refreshes share gh', async () => {
    const accounts = await open('slow', 'git@gh-me:o/r.git', { tested: false });
    fs.writeFileSync(at('gh-delay'), '0.5');
    const refreshing = Promise.all([1, 2, 3, 4, 5].map(() => accounts.refresh()));
    await accounts.repoLoaded;
    assert.equal(accounts.item.shown, true);
    assert.equal(accounts.gh.loaded, false);
    assert.match(accounts.item.text, /loading/);
    await refreshing;
    fs.writeFileSync(at('gh-delay'), '0');
    assert.deepEqual(accounts.gh.active, { 'github.com': 'me' });
    assert.equal(calls('status'), 1);
    await settle(() => accounts.state.account?.login === 'me'); // the first run's background test
  });

  await t.test('a token in origin is never shown', async () => {
    const accounts = await open('token', 'https://ghp_secret@github.com/o/r.git');
    const rows = (await new RepoView(accounts).getChildren()).map(n => `${n.item.label} ${n.item.tooltip}`).join('\n');
    assert.doesNotMatch(accounts.item.text + accounts.item.tooltip.value + rows, /secret/);
    await setProject(accounts, me);
    assert.equal(git('token', 'remote', 'get-url', 'origin'), 'git@gh-me:o/r.git');
    assert.doesNotMatch(messages.join('\n'), /secret/);
  });

  await t.test('the push URL decides the account, and is the one that gets fixed', async () => {
    const accounts = await open('push', 'git@gh-me:up/r.git');
    git('push', 'config', 'remote.origin.pushurl', 'git@gh-work:me/r.git');
    await accounts.refresh();
    assert.equal(accounts.state.account.login, 'work');
    await setProject(accounts, me);
    assert.equal(git('push', 'remote', 'get-url', '--push', 'origin'), 'git@gh-me:me/r.git');
    assert.equal(git('push', 'remote', 'get-url', 'origin'), 'git@gh-me:up/r.git');
  });

  await t.test('Undo puts back origin, the identity, the project file and gh', async () => {
    const accounts = await open('undo', 'https://me:pw@github.com/o/r.git');
    stub.answer = (text, buttons) => (buttons.includes('Undo') ? 'Undo' : undefined);
    await setProject(accounts, work);
    assert.ok(messages.some(m => /^info: undo uses work: origin uses gh-work, commits by W <w@x.example>, gh signed in as work$/.test(m)), messages.join('\n'));
    await settle(() => messages.some(m => /back to how it was/.test(m)));
    assert.equal(git('undo', 'config', 'remote.origin.url'), 'https://me:pw@github.com/o/r.git');
    assert.equal(git('undo', 'config', 'user.email'), 'me@x.example');
    assert.equal(fs.existsSync(at('undo/.git-account')), false);
    assert.equal(fs.readFileSync(at('gh-active'), 'utf8').trim(), 'me');
  });

  await t.test('a .git-account file that can\'t be read is still to do after Fix all', async () => {
    const accounts = await open('broken', 'git@gh-me:o/r.git');
    fs.writeFileSync(at('broken/.git-account'), 'nope');
    await accounts.refresh();
    await applyAccount(accounts, accounts.state.want);
    assert.deepEqual(messages, ['warn: broken uses me. Still to do: .git-account isn\'t JSON']);
  });

  await t.test('a project with only a name matches a repo with that name', async () => {
    const accounts = await open('name', 'git@gh-me:o/r.git');
    settings.identities = {};
    fs.writeFileSync(at('name/.git-account'), '{"account":"me","name":"Me"}');
    await accounts.refresh();
    const row = (await new RepoView(accounts).getChildren()).find(n => n.item.label.startsWith('Commits as'));
    assert.equal(row.item.description, 'Matches me');
  });

  await t.test('a row that needs attention has a warning icon and says so to screen readers', async () => {
    const accounts = await open('a11y', 'git@gh-work:o/r.git');
    const row = (await new RepoView(accounts).getChildren()).find(n => n.item.label.startsWith('gh signed in'));
    assert.equal(row.item.iconPath.id, 'warning');
    assert.match(row.item.accessibilityInformation.label, /^Warning: gh signed in as me/);
  });

  await t.test('the active file\'s nested repo is the one shown, and stays while no file is active', async () => {
    const accounts = await open('parent/a', 'git@gh-me:o/a.git');
    fs.mkdirSync(at('parent/b/src'), { recursive: true });
    git('parent/b', 'init', '-q');
    folders.splice(0, 1, { uri: vscode.Uri.file(at('parent')) });
    const edit = file => { vscode.window.activeTextEditor = file && { document: { uri: vscode.Uri.file(at(file)) } }; };
    for (const [file, root] of [['parent/a/x', 'parent/a'], ['parent/b/src/y', 'parent/b'], [undefined, 'parent/b']]) {
      edit(file);
      await accounts.refreshIfMoved();
      await accounts.refresh();
      assert.equal(accounts.repo.root, at(root));
    }
  });

  await t.test('a host whose key changed is tested again, without keeping the old account', async () => {
    const accounts = await open('stale', 'git@gh-me:o/r.git');
    try {
      fs.writeFileSync(at('.ssh/gh-me.pub'), 'someone-else');
      accounts.sshChanged();
      await accounts.refresh();
      await settle(() => accounts.state.account?.login === 'someone-else');
    } finally {
      fs.writeFileSync(at('.ssh/gh-me.pub'), 'me');
    }
  });

  await t.test('removing an account takes its identity and the SSH host the setup added, after asking', async () => {
    const config = fs.readFileSync(at('.ssh/config'), 'utf8');
    const block = core.serverHostBlock(core.serverFor('github.com'), 'me', '~/.ssh/github_me');
    fs.writeFileSync(at('.ssh/config'), core.insertHostBlock(config.replace('Host gh-me\n  HostName github.com\n', ''), block));
    fs.renameSync(at('.ssh/gh-me.pub'), at('.ssh/github-me.pub'));
    const accounts = await open('remove', 'git@github-me:o/r.git');
    const before = fs.readFileSync(at('.ssh/config'), 'utf8');
    stub.answer = (text, items) => (/^Remove me/.test(text) && !items.includes('Remove') && Array.isArray(items) && items[0]?.run
      ? items.filter(i => !/gh sign-in/.test(i.label)) : undefined);
    await removeAccount(accounts, me); // not confirmed
    assert.equal(fs.readFileSync(at('.ssh/config'), 'utf8'), before);
    const pick = stub.answer;
    stub.answer = (text, items) => (items.includes('Remove') ? 'Remove' : pick(text, items));
    await removeAccount(accounts, me);
    assert.doesNotMatch(fs.readFileSync(at('.ssh/config'), 'utf8'), /github-me/);
    assert.match(fs.readFileSync(at('.ssh/config'), 'utf8'), /Host gh-work/);
    assert.deepEqual(Object.keys(settings.identities), ['github.com/work']);
    assert.ok(fs.existsSync(at('.ssh/github-me.pub')));
  });
});
