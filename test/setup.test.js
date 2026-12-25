'use strict';
// "Add an account" from the first question to the last for each kind of server, the menu's rows, and cloning a repo that
// brings a .git-account link; with scripts in place of gh and ssh.

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gag-setup-')));
const at = (...parts) => path.join(home, ...parts);
const read = file => fs.readFileSync(at(file), 'utf8');
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text, { mode });
};
// gh's accounts are in $HOME/gh as "host login active scopes"; it adds keys to $HOME/keys/<token>, whose token it got
write('bin/gh', `#!/bin/sh
case "$1 $2" in
"auth status") awk '{print $1; print "  ✓ Logged in to " $1 " account " $2 " (keyring)"; print "  - Active account: " $3
  print "  - Token scopes: \\047" $4 "\\047"}' "$HOME/gh" ;;
"auth login") echo "$4 octo true admin:public_key" >> "$HOME/gh" ;;
"auth refresh") sed -i.bak "s/repo$/admin:public_key/" "$HOME/gh" ;;
"auth token") echo "gho_****$6" ;;
"api user") echo '{"id":7,"login":"octo","name":"Octo Cat","email":"public@x.example"}' ;;
"api meta") cut -d' ' -f1,2 "$HOME/hostkey.pub" ;;
"ssh-key add") cat "$3" >> "$HOME/keys/server"; echo "$GH_HOST \${GH_TOKEN:-none} \${GH_ENTERPRISE_TOKEN:-none}" >> "$HOME/uploads" ;;
esac
exit 0
`, 0o755);
write('bin/ssh', `#!/bin/sh
for last; do :; done; alias=\${last#git@}
get() { awk -v a="$alias" -v k="$1" '$1=="Host"{on=($2==a)} on&&$1==k{print $2}' "$HOME/.ssh/config" | head -1; }
key=$(get IdentityFile | sed "s#^~#$HOME#"); host=$(get HostName)
if [ "$1" = -G ]; then printf 'hostname %s\\nport %s\\nidentityfile %s\\n' "\${host:-$alias}" "$(get Port | grep . || echo 22)" "$key"; exit; fi
[ -f "$key.pub" ] && grep -qF "$(cat "$key.pub")" "$HOME/keys/server" || { echo 'Permission denied (publickey).' >&2; exit 255; }
case "$host" in *azure*) echo 'remote: Shell access is not supported.' >&2 ;; *) echo "Hi $(cut -d' ' -f3 "$key.pub" | cut -d@ -f1)! You've successfully authenticated" >&2 ;; esac
exit 1
`, 0o755);
write('bin/ssh-keyscan', '#!/bin/sh\nfor last; do :; done; echo "$last $(cut -d" " -f1,2 "$HOME/hostkey.pub")"\n', 0o755);
write('gh', '');
write('keys/server', '');
write('.gitconfig', '[user]\n\tname = Global\n[init]\n\tdefaultBranch = main\n');
execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', at('hostkey')]);
Object.assign(process.env, { HOME: home, XDG_CONFIG_HOME: at('.config'), PATH: `${at('bin')}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: at('.gitconfig'), GIT_CONFIG_NOSYSTEM: '1' });
for (const name of ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_CONFIG_DIR']) delete process.env[name];

const { vscode, messages, settings, folders, stub } = require('./vscodeStub');
const { Accounts } = require('../src/accounts');
const { addAccount } = require('../src/setup');
const { showMenu } = require('../src/ui/menu');
const { cloneAs } = require('../src/actions/clone');

const git = (repo, ...args) => execFileSync('git', args, { cwd: at(repo), encoding: 'utf8' }).trim();
const memory = {};
const accounts = new Accounts({ globalState: { get: (k, d) => memory[k] ?? d, update: async (k, v) => { memory[k] = v; } } });
accounts.checkHosts = false;

/** Terminals run their program for real, except that ssh-keygen gets an empty passphrase, as if Enter was pressed twice. */
stub.terminal = (cmd, args) => spawnSync(cmd, cmd === 'ssh-keygen' ? [...args, '-q', '-N', ''] : args).status;
/** Pick rows and buttons whose text has one of these parts, and type the texts by the input's title. */
function answer(picks, texts = {}) {
  messages.length = 0;
  stub.answer = (title, choices) => choices.flat().find(c => picks.some(p => (c.label ?? (typeof c === 'string' ? c : '')).includes(p)));
  stub.input = title => Object.entries(texts).find(([part]) => title.includes(part))?.[1];
}

test('adding accounts', { skip: process.platform === 'win32' && 'needs sh scripts' }, async t => {
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(at('repo'));
  git('repo', 'init', '-q');
  git('repo', 'remote', 'add', 'origin', 'https://github.com/o/r.git');
  folders.push({ uri: vscode.Uri.file(at('repo')) });
  await accounts.refresh({ gh: true });

  await t.test('GitHub: gh signs in and uploads the key, and the open repo gets the account', async () => {
    answer(['GitHub', 'Create an SSH key', 'Add', '7+octo', 'Use it for repo'], { 'commit name': 'Octo' });
    await addAccount(accounts);
    assert.match(read('.ssh/config'), /Host github-octo\n/);
    assert.match(read('.ssh/known_hosts'), /ssh-ed25519/);
    assert.equal(read('uploads'), 'github.com gho_****octo none\n');
    assert.deepEqual(settings.identities, { 'github.com/octo': { name: 'Octo', email: '7+octo@users.noreply.github.com' } });
    assert.equal(git('repo', 'remote', 'get-url', 'origin'), 'git@github-octo:o/r.git');
    assert.equal(git('repo', 'config', '--local', 'user.email'), '7+octo@users.noreply.github.com');
    assert.deepEqual(accounts.state.problems, []);
    assert.doesNotMatch(JSON.stringify([memory, messages, settings]), /gho_/);
  });

  await t.test('GitHub Enterprise: the same through gh, after giving it permission to add keys', async () => {
    fs.appendFileSync(at('gh'), 'ghe.example.com octo true repo\n');
    settings.selfHostedServers = { 'ghe.example.com': 'github' };
    answer(['ghe.example.com', 'octo', 'Create an SSH key', 'Add', 'Trust', 'public@x.example'], { 'commit name': 'Octo' });
    await addAccount(accounts);
    assert.equal(read('uploads').split('\n')[1], 'ghe.example.com none gho_****octo');
    assert.equal(accounts.aliasFor({ host: 'ghe.example.com', login: 'octo' }), 'ghe-example-com-octo');
    assert.equal(git('repo', 'remote', 'get-url', 'origin'), 'git@github-octo:o/r.git');
  });

  await t.test('Azure DevOps: the key is added by hand, and the account gets the name given', async () => {
    const pages = stub.opened.length;
    answer(['Azure DevOps', 'Create an SSH key', 'Add', 'Trust', 'I added it'], { 'account name': 'work', organization: 'acme', 'commit name': 'W', 'commit email': 'w@acme.example' });
    const choose = stub.answer;
    stub.answer = (title, choices) => {
      if (choices.includes('I added it')) fs.appendFileSync(at('keys/server'), `${stub.clipboard}\n`);
      return choose(title, choices);
    };
    await addAccount(accounts);
    assert.match(stub.opened[pages], /dev\.azure\.com\/acme/);
    assert.match(stub.clipboard, /^ssh-rsa /);
    assert.equal(accounts.label({ host: 'dev.azure.com', login: 'work' }), 'work · Azure DevOps');
    assert.ok(accounts.aliasFor({ host: 'dev.azure.com', login: 'work' }));
    assert.deepEqual(settings.identities['dev.azure.com/work'], { name: 'W', email: 'w@acme.example' });
  });

  await t.test('giving up at any question leaves the ssh config and settings as they were', async () => {
    const before = [read('.ssh/config'), JSON.stringify(settings), fs.readdirSync(at('.ssh')).join()];
    for (const picks of [[], ['GitLab'], ['GitLab', 'Skip'], ['Self-hosted server']]) {
      answer(picks, picks.includes('Skip') ? { username: 'mona' } : {});
      await addAccount(accounts);
      assert.deepEqual([read('.ssh/config'), JSON.stringify(settings), fs.readdirSync(at('.ssh')).join()], before, picks.join());
    }
  });

  await t.test('every menu row opens (the guard\'s turns it on at once), and closing what it asks changes nothing', async () => {
    let rows;
    stub.pick = picker => { rows = picker.items; };
    await showMenu(accounts);
    const labels = rows.filter(r => r.kind !== vscode.QuickPickItemKind.Separator).map(r => r.label);
    assert.ok(labels.length >= 15, labels.join('\n'));
    assert.doesNotMatch(JSON.stringify(rows), /undefined|\{\d\}|\[object/);
    const before = [read('.ssh/config'), JSON.stringify(settings), git('repo', 'config', '--list', '--local')];
    for (const label of labels.filter(l => !l.includes('guard'))) {
      answer([]);
      stub.pick = picker => picker.items.find(i => i.label === label);
      await showMenu(accounts);
      assert.deepEqual(messages.filter(m => /^(error|log)/.test(m)), [], label);
    }
    assert.deepEqual([read('.ssh/config'), JSON.stringify(settings), git('repo', 'config', '--list', '--local')], before);
  });

  await t.test('a cloned repo\'s .git-account link is not written through', async () => {
    fs.mkdirSync(at('evil'));
    write('victim', 'precious');
    git('evil', 'init', '-q');
    fs.symlinkSync(at('victim'), at('evil/.git-account'));
    git('evil', 'add', '-A');
    git('evil', '-c', 'user.email=x@x', 'commit', '-qm', 'x');
    fs.mkdirSync(at('out'));
    stub.open = () => [at('out')];
    stub.terminal = (cmd, [clone, url, dest]) => {
      assert.equal(url, 'git@github-octo:o/evil.git');
      return spawnSync(cmd, [clone, '-q', at('evil'), dest]).status;
    };
    answer([], { 'Clone as octo': 'o/evil' });
    await cloneAs(accounts, { host: 'github.com', login: 'octo' });
    assert.equal(read('victim'), 'precious');
    assert.match(messages.join('\n'), /The clone isn't pinned to octo: .*symbolic link/);
    assert.equal(git('out/evil', 'config', 'user.name'), 'Octo');
  });
});
