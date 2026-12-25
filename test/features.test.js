'use strict';
// The newer actions together on real repos, with a stand-in for vscode and scripts in place of gh and ssh.

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gag-features-')));
const at = (...parts) => path.join(home, ...parts);
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text, { mode });
};
write('bin/gh', `#!/bin/sh
case "$2" in status) for h in github.com ghe.example.com; do echo $h; for a in me work; do echo "  ✓ Logged in to $h account $a (keyring)"
  [ "$a" = "$(cat "$HOME/gh-$h")" ] && echo "  - Active account: true"; done; done ;;
switch) echo "$6" > "$HOME/gh-$4" ;; esac
exit 0
`, 0o755);
// ssh signs in as the account named in the key file's comment, like a server that knows its keys
write('bin/ssh', `#!/bin/sh
for last; do :; done; alias=\${last#git@}
key=$(awk -v a="$alias" '$1=="Host"{on=($2==a)} on&&$1=="IdentityFile"{print $2}' "$HOME/.ssh/config" | sed "s#^~#$HOME#")
if [ "$1" = -G ]; then printf 'hostname github.com\\nport 22\\nidentityfile %s\\n' "$key"; exit; fi
login=$(cut -d' ' -f3 "$key.pub" 2>/dev/null | cut -d@ -f1); [ -n "$login" ] || { echo 'Permission denied (publickey).' >&2; exit 255; }
echo "Hi $login! You've successfully authenticated" >&2; exit 1
`, 0o755);
write('gh-github.com', 'me\n');
write('gh-ghe.example.com', 'work\n');
write('.gitconfig', '[init]\n\tdefaultBranch = main\n');
write('.ssh/known_hosts', '');
for (const login of ['me', 'work']) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `${login}@x`, '-f', at('.ssh', `github_${login}`)]);
Object.assign(process.env, { HOME: home, XDG_CONFIG_HOME: at('.config'), PATH: `${at('bin')}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: at('.gitconfig'), GIT_CONFIG_NOSYSTEM: '1' });
for (const name of ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_CONFIG_DIR']) delete process.env[name];

const { vscode, messages, settings, folders, stub } = require('./vscodeStub');
const core = require('../src/core');
const { Accounts } = require('../src/accounts');
const { followInTerminals } = require('../src/followProject');
const { syncGuard } = require('../src/guardSync');
const { ReposView, fixAllRepos } = require('../src/ui/reposView');
const { RepoView } = require('../src/ui/repoView');
const { setProject } = require('../src/actions/project');
const { toggleGuard } = require('../src/actions/guard');
const { fixCommits } = require('../src/actions/commits');
const { setSigning } = require('../src/actions/signing');
const { checkHttps } = require('../src/actions/httpsAccount');
const { offerSuggestion } = require('../src/actions/suggest');
const { exportAccounts, importAccounts } = require('../src/actions/transfer');
const { manageKey } = require('../src/actions/keyCare');
const { signInCli } = require('../src/actions/cliSignIn');
const { folderRules } = require('../src/actions/folderRules');

write('.ssh/config', `${['me', 'work'].map(l => core.serverHostBlock(core.serverFor('github.com'), l, `~/.ssh/github_${l}`)).join('\n\n')}\n`);
const git = (repo, ...args) => execFileSync('git', args, { cwd: at(repo), encoding: 'utf8' }).trim();
const me = { host: 'github.com', login: 'me' };
const work = { host: 'github.com', login: 'work' };
const settle = async done => {
  const isDone = () => { // git config has no value for a moment while Undo sets it again
    try { return done(); } catch { return false; }
  };
  for (let i = 0; i < 150 && !isDone(); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(isDone(), `timed out; messages:\n${messages.join('\n')}`);
};
/** Answer questions by [part of the title or message, choice]: a button's text, or a function over a picker's items. */
const answers = (...rules) => {
  stub.answer = (text, choices) => {
    const picker = typeof choices.find(c => !c?.modal) === 'object';
    const rule = rules.find(([part, choice]) => String(text).includes(part) && picker === (typeof choice === 'function'));
    return picker ? rule?.[1](choices) : choices.includes(rule?.[1]) ? rule[1] : undefined;
  };
};
const labelled = part => items => items.find(i => i.label.includes(part));

const memory = {};
const variables = new Map();
const context = {
  globalState: { get: (k, d) => memory[k] ?? d, update: async (k, v) => { memory[k] = v; } },
  environmentVariableCollection: { get: k => variables.has(k) ? { value: variables.get(k) } : undefined, replace: (k, v) => variables.set(k, v), delete: k => variables.delete(k) },
};
function makeRepo(name, origin) {
  fs.mkdirSync(at(name), { recursive: true });
  git(name, 'init', '-q');
  if (origin) git(name, 'remote', 'add', 'origin', origin);
  git(name, 'config', 'user.name', 'Me');
  git(name, 'config', 'user.email', 'me@x.example');
}
async function open(name, origin) {
  if (origin !== undefined) makeRepo(name, origin);
  folders.splice(0, folders.length, { uri: vscode.Uri.file(at(name)) });
  settings.identities = { 'github.com/me': { name: 'Me', email: 'me@x.example' }, 'github.com/work': { name: 'W', email: 'w@x.example' } };
  settings.folderAccounts = {};
  write('gh-github.com', 'me\n');
  messages.length = 0;
  answers();
  const accounts = new Accounts(context);
  if (!memory.sshProbes) await accounts.testHosts();
  accounts.checkHosts = false;
  await accounts.refresh({ gh: true });
  return accounts;
}

test('features on real repos', { skip: process.platform === 'win32' && 'needs sh scripts' }, async t => {
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));

  await t.test('the guard follows the project\'s account, and git obeys it', async () => {
    const accounts = await open('guard', 'git@github-me:o/r.git');
    answers(['checks commits', 'Choose its account'], ['Account for', items => items.find(i => i.account.login === 'me')]);
    await toggleGuard(accounts);
    await settle(() => messages.some(m => /The guard is on in guard/.test(m)));
    await syncGuard(accounts);
    assert.equal(git('guard', 'config', 'git-accounts-manager.email'), 'me@x.example');
    const commit = () => spawnSync('git', ['commit', '-q', '--allow-empty', '-m', 'x'], { cwd: at('guard'), encoding: 'utf8' });
    assert.equal(commit().status, 0);
    git('guard', 'config', 'user.email', 'w@x.example');
    assert.match(commit().stderr, /would use w@x\.example/);
    answers();
    await setProject(accounts, work);
    await syncGuard(accounts);
    assert.deepEqual(git('guard', 'config', '--get-all', 'git-accounts-manager.email').split('\n'), ['w@x.example']);
    assert.equal(commit().status, 0);
    fs.rmSync(at('guard/.git/hooks/pre-push'));
    await accounts.refresh();
    assert.deepEqual(accounts.state.problems, ['The commit and push guard is on, but it isn\'t in this repo\'s hooks']);
    answers(['its hooks are gone', 'Turn off']);
    await toggleGuard(accounts);
    assert.equal(accounts.repo.guard, undefined);
    assert.doesNotMatch(git('guard', 'config', '--list'), /git-accounts-manager/);
  });

  await t.test('unpushed commits by another account are found, changed, and brought back', async () => {
    const accounts = await open('commits', 'git@github-work:o/r.git');
    git('commits', 'commit', '-q', '--allow-empty', '-m', 'wrong');
    const old = git('commits', 'rev-parse', 'HEAD');
    await accounts.refresh();
    assert.equal(accounts.state.commits.length, 1);
    let undo;
    answers(['Commits to change', items => items], ['Change the author', 'Change']);
    const answer = stub.answer;
    stub.answer = (text, choices) => (choices.includes('Undo') ? new Promise(resolve => { undo = () => resolve('Undo'); }) : answer(text, choices));
    await fixCommits(accounts);
    assert.equal(git('commits', 'log', '-1', '--format=%an <%ae> %cn'), 'W <w@x.example> W');
    assert.equal(accounts.state.commits.length, 0);
    undo();
    await settle(() => messages.some(m => /back to how it was/.test(m)));
    assert.equal(git('commits', 'rev-parse', 'HEAD'), old);
  });

  await t.test('signing follows the account, and commits verify', async () => {
    const accounts = await open('signing', 'git@github-me:o/r.git');
    answers(['Sign commits as', labelled('Its SSH key')], ['Commit as', 'Yes']);
    await setSigning(accounts, me);
    assert.equal(settings.identities['github.com/me'].signingKey, '~/.ssh/github_me.pub');
    assert.equal(git('signing', 'config', 'gpg.format'), 'ssh');
    git('signing', 'commit', '-q', '--allow-empty', '-m', 'x');
    assert.match(git('signing', 'cat-file', 'commit', 'HEAD'), /BEGIN SSH SIGNATURE/);
    assert.deepEqual(accounts.state.problems, []);
    answers();
    await setProject(accounts, work); // work has no key: signing with me's stops
    assert.equal(git('signing', 'config', 'commit.gpgsign'), 'false');
    assert.deepEqual(accounts.state.problems, []);
  });

  await t.test('every wrong remote is fixed, and the push remote is git\'s', async () => {
    const accounts = await open('remotes', 'git@github-work:me/r.git');
    git('remotes', 'remote', 'add', 'fork', 'git@github-work:me/fork.git');
    git('remotes', 'config', 'remote.pushDefault', 'fork');
    await accounts.refresh();
    assert.equal(accounts.repo.remoteName, 'fork');
    await setProject(accounts, me);
    assert.equal(git('remotes', 'remote', 'get-url', 'fork'), 'git@github-me:me/fork.git');
    assert.equal(git('remotes', 'remote', 'get-url', 'origin'), 'git@github-me:me/r.git');
    assert.deepEqual(accounts.state.problems, []);
  });

  await t.test('the credential helper is asked for its account, and its password goes nowhere', async () => {
    const accounts = await open('https', 'https://github.com/o/r.git');
    write('bin/helper', '#!/bin/sh\n[ "$1" = get ] && printf "username=work\\npassword=hunter2\\n"\nexit 0\n', 0o755);
    git('https', 'config', 'credential.helper', at('bin/helper'));
    await accounts.refresh();
    assert.equal(accounts.state.account, null);
    await checkHttps(accounts);
    assert.equal(accounts.state.account.login, 'work');
    assert.doesNotMatch(JSON.stringify([memory, messages, accounts.state]), /hunter2/);
  });

  await t.test('gh on an Enterprise server follows that server\'s repos', async () => {
    const accounts = await open('ghe', 'https://me@ghe.example.com/o/r.git');
    await setProject(accounts, { host: 'ghe.example.com', login: 'me' });
    assert.equal(fs.readFileSync(at('gh-ghe.example.com'), 'utf8').trim(), 'me');
    assert.equal(fs.readFileSync(at('gh-github.com'), 'utf8').trim(), 'me');
    assert.equal(accounts.label(accounts.state.want), 'me · ghe.example.com');
  });

  await t.test('an owner\'s next repo is offered the account of the one before', async () => {
    let accounts = await open('acme1', 'git@github-work:acme/one.git');
    await setProject(accounts, work);
    accounts = await open('acme2', 'git@github-me:acme/two.git');
    const rows = (await new RepoView(accounts).getChildren()).map(n => n.item.description).join('\n');
    assert.match(rows, /Repos of acme usually use work/);
    answers(['usually use', 'Use work']);
    await offerSuggestion(accounts);
    assert.equal(JSON.parse(fs.readFileSync(at('acme2/.git-account'), 'utf8')).account, 'work');
    assert.equal(git('acme2', 'remote', 'get-url', 'origin'), 'git@github-work:acme/two.git');
  });

  await t.test('the workspace\'s repos are listed and fixed together, with one Undo', async () => {
    makeRepo('all/a', 'git@github-me:x/a.git');
    makeRepo('all/b', 'git@github-work:x/b.git');
    makeRepo('all/none', '');
    write('all/a/.git-account', '{"account":"work"}');
    const accounts = await open('all');
    const view = new ReposView(accounts);
    const nodes = await view.getChildren();
    assert.deepEqual(nodes.map(n => `${n.item.label}: ${n.item.description}`),
      ['a: work · 3 problems', 'b: work · 2 problems', 'none: no known git host']);
    let undo;
    stub.answer = (text, choices) => (/^Fix 2 repos/.test(text) ? 'Fix' : choices.includes('Undo') ? new Promise(resolve => { undo = () => resolve('Undo'); }) : undefined);
    await fixAllRepos(accounts, view);
    assert.deepEqual((await view.getChildren()).map(n => n.item.description), ['work', 'work', 'no known git host']);
    assert.equal(git('all/a', 'remote', 'get-url', 'origin'), 'git@github-work:x/a.git');
    assert.equal(fs.readFileSync(at('gh-github.com'), 'utf8').trim(), 'me'); // gh is left alone
    undo();
    await settle(() => git('all/a', 'remote', 'get-url', 'origin') === 'git@github-me:x/a.git' && git('all/b', 'config', 'user.email') === 'me@x.example');
  });

  await t.test('folder rules are added without JSON, and to git after asking', async () => {
    const accounts = await open('ruled/r', 'git@github-work:o/r.git');
    stub.open = () => [at('ruled')];
    answers(['Folder rules', labelled('Add a folder')], ['Account for repos', items => items.find(i => i.account.login === 'work')]);
    await folderRules(accounts);
    assert.deepEqual(settings.folderAccounts, { '~/ruled': 'github.com/work' });
    answers(['Folder rules', labelled('in git itself too')]);
    await folderRules(accounts); // not confirmed
    assert.doesNotMatch(fs.readFileSync(at('.gitconfig'), 'utf8'), /includeIf/);
    answers(['Folder rules', labelled('in git itself too')], ['Add these lines', 'Add']);
    await folderRules(accounts);
    git('ruled/r', 'config', '--unset', 'user.email');
    assert.equal(git('ruled/r', 'config', 'user.email'), 'w@x.example');
    answers(['Folder rules', labelled('Stop using')]);
    await folderRules(accounts);
    assert.doesNotMatch(fs.readFileSync(at('.gitconfig'), 'utf8'), /includeIf/);
  });

  await t.test('accounts are exported and imported, keeping what is there', async () => {
    const accounts = await open('transfer', 'git@github-me:o/r.git');
    stub.open = () => [at('export.json')];
    await exportAccounts(accounts);
    settings.identities = { 'github.com/me': { name: 'Kept', email: 'kept@x.example' } };
    answers(['Import these', 'Import']);
    await importAccounts(accounts);
    assert.deepEqual(settings.identities, { 'github.com/me': { name: 'Kept', email: 'kept@x.example' }, 'github.com/work': { name: 'W', email: 'w@x.example' } });
    assert.match(messages.at(-1), /Everything in that file is set up here/);
  });

  await t.test('a key is replaced, and the old one comes back when the new one fails', async () => {
    const accounts = await open('keys', 'git@github-me:o/r.git');
    let comment = 'me@x';
    stub.terminal = (cmd, args) => {
      if (cmd !== 'ssh-keygen') return 1;
      return spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', comment, '-f', args[args.indexOf('-f') + 1]]).status;
    };
    // put gh's key upload out of the way: the server is asked by hand
    accounts.gh = { ...accounts.gh, accounts: [] };
    answers(['SSH key of', labelled('Replace it')], ['Replace the SSH key', 'Replace'], ['Add the SSH key', 'I added it']);
    write('.ssh/known_hosts', execFileSync('sh', ['-c', `printf 'github.com '; cut -d' ' -f1,2 ${at('.ssh/github_me.pub')}`], { encoding: 'utf8' }));
    await manageKey(accounts, me);
    const config = () => fs.readFileSync(at('.ssh/config'), 'utf8');
    const name = /IdentityFile ~\/\.ssh\/(github_me_\d{8})\n/.exec(config())?.[1];
    assert.ok(name, messages.join('\n'));
    assert.ok(fs.existsSync(at('.ssh/github_me')));
    comment = 'stranger@x';
    accounts.gh = { ...accounts.gh, accounts: [] };
    await manageKey(accounts, me);
    assert.match(messages.at(-1), /doesn't sign in as me \(stranger\), so SSH host github-me uses the old one again/);
    assert.match(config(), new RegExp(`IdentityFile ~/\\.ssh/${name}\\n`));
    assert.equal(accounts.aliasFor(me), 'github-me');
  });

  await t.test('glab signs in to a folder of the account\'s own, which its terminals get', async () => {
    const accounts = await open('gitlab', 'git@gitlab.com:g/r.git');
    write('bin/glab', '#!/bin/sh\nexit 0\n', 0o755);
    await accounts.remember('gitlab.com', 'mona');
    await accounts.refresh();
    const mona = { host: 'gitlab.com', login: 'mona' };
    followInTerminals(accounts);
    assert.equal(variables.size, 0);
    let used;
    stub.terminal = (cmd, args, env) => { used = [cmd, ...args, env.GLAB_CONFIG_DIR]; return 0; };
    await signInCli(accounts, mona);
    const dir = at('.config/git-accounts-manager/glab/gitlab.com/mona');
    assert.deepEqual(used, ['glab', 'auth', 'login', '--hostname', 'gitlab.com', dir]);
    followInTerminals(accounts);
    assert.deepEqual([...variables], [['GLAB_CONFIG_DIR', dir]]);
    followInTerminals(await open('guard'));
    assert.equal(variables.size, 0);
  });
});
