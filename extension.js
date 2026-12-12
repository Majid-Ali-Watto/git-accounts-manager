'use strict';
// Status bar item and menu for the GitHub account the open repo pushes as, through git, gh and ssh (no npm packages).

const vscode = require('vscode');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const parse = require('./lib/parse');

const SSH_CONFIG = path.join(os.homedir(), '.ssh', 'config');
const GH_EVERY_MS = 30_000; // `gh auth status` asks GitHub, so it is read at most this often

/** Run a program without a shell; never rejects. */
function run(cmd, args, cwd, timeout = 15_000) {
  return new Promise(resolve => {
    execFile(cmd, args, { cwd, timeout, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (error, stdout, stderr) =>
      resolve({ ok: !error, out: String(stdout), err: String(stderr), missing: error?.code === 'ENOENT' }));
  });
}

function firstLine(text) {
  return text.trim().split('\n').pop() || 'no answer';
}

class Accounts {
  constructor(context) {
    this.context = context;
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
    this.item.command = 'githubAccounts.menu';
    this.gh = { accounts: [], active: null, at: 0, error: '' };
    this.repo = null; // {root, remote, email, name}
    this.state = null; // parse.judge result
  }

  get logins() {
    return this.context.globalState.get('sshLogins', {});
  }

  get identities() {
    return vscode.workspace.getConfiguration('githubAccounts').get('identities', {});
  }

  /** GitHub host aliases from ~/.ssh/config, plus github.com itself (the default key). */
  hosts() {
    let text = '';
    try {
      text = fs.readFileSync(SSH_CONFIG, 'utf8');
    } catch {
      // no ssh config: only github.com
    }
    const aliases = parse.sshHosts(text).map(h => h.alias);
    if (!aliases.some(a => a.toLowerCase() === 'github.com')) aliases.push('github.com');
    return aliases;
  }

  /** Ask GitHub which login each host's key belongs to; remembered until the next test. */
  async testHosts() {
    const results = await Promise.all(this.hosts().map(async alias => {
      const r = await run('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', `git@${alias}`]);
      const login = parse.sshLogin(r.err + r.out);
      return { alias, login, error: login ? '' : r.missing ? 'ssh is not installed' : firstLine(r.err) };
    }));
    await this.context.globalState.update('sshLogins', Object.fromEntries(results.map(r => [r.alias, r.login])));
    return results;
  }

  async readGh(force = false) {
    if (!force && Date.now() - this.gh.at < GH_EVERY_MS) return;
    const r = await run('gh', ['auth', 'status', '--hostname', 'github.com']);
    const accounts = parse.ghAccounts(r.out + r.err);
    this.gh = {
      accounts,
      active: accounts.find(a => a.active)?.login ?? null,
      at: Date.now(),
      error: r.missing ? 'gh is not installed' : accounts.length ? '' : firstLine(r.err),
    };
  }

  folder() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const folder = (uri && vscode.workspace.getWorkspaceFolder(uri)) ?? vscode.workspace.workspaceFolders?.[0];
    return folder?.uri.scheme === 'file' ? folder.uri.fsPath : null;
  }

  async readRepo() {
    const folder = this.folder();
    const top = folder ? await run('git', ['rev-parse', '--show-toplevel'], folder) : { ok: false };
    if (!top.ok) return null;
    const root = top.out.trim();
    const [remote, email, name] = await Promise.all([
      run('git', ['remote', 'get-url', 'origin'], root),
      run('git', ['config', 'user.email'], root),
      run('git', ['config', 'user.name'], root),
    ]);
    return { root, remote: remote.ok ? remote.out.trim() : '', email: email.out.trim(), name: name.out.trim() };
  }

  async refresh({ gh = false } = {}) {
    if (!this.context.globalState.get('sshLogins') && !this.testing) {
      // first run: learn the logins in the background (a blocked port takes the whole timeout), then show them
      this.testing = this.testHosts().then(() => this.refresh()).finally(() => (this.testing = null));
    }
    await this.readGh(gh);
    this.repo = await this.readRepo();
    this.state = this.repo
      ? parse.judge(this.repo, { active: this.gh.active, tokenFromEnv: Boolean(process.env.GH_TOKEN) }, this.logins, this.identities)
      : null;
    this.render();
  }

  render() {
    const s = this.state;
    const tip = new vscode.MarkdownString('', true);
    tip.supportThemeIcons = true;
    const ghLine = this.gh.error ? `gh: ${this.gh.error}` : `gh signed in as **${this.gh.active ?? 'nobody'}**`;
    if (!s?.login) {
      this.item.text = `$(github) ${this.gh.active ?? 'gh'}`;
      this.item.backgroundColor = s?.problems.length ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
      tip.appendMarkdown(`${s?.problems.join('\n\n') ?? (this.repo ? 'No GitHub remote named origin' : 'No git repo open')}\n\n${ghLine}`);
    } else {
      const warn = s.problems.length > 0;
      this.item.text = `$(${warn ? 'warning' : 'github'}) ${s.login}`;
      this.item.backgroundColor = warn ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
      tip.appendMarkdown(`**${s.remote.owner}/${s.remote.repo}** pushes as **${s.login}** over ${s.via}\n\n`);
      tip.appendMarkdown(`Commits: ${this.repo.name || '(no name)'} <${this.repo.email || 'no email'}>\n\n${ghLine}`);
      if (warn) tip.appendMarkdown(`\n\n---\n\n$(warning) ${s.problems.join('\n\n$(warning) ')}`);
    }
    tip.appendMarkdown('\n\nClick for account actions');
    this.item.tooltip = tip;
    this.item.show();
  }

  /** Logins this laptop can push as: known SSH logins and gh accounts. */
  knownLogins() {
    const all = [...Object.values(this.logins), ...this.gh.accounts.map(a => a.login)].filter(Boolean);
    return all.filter((login, i) => all.findIndex(l => parse.same(l, login)) === i);
  }

  async menu() {
    await this.refresh({ gh: true });
    const s = this.state;
    const login = s?.login;
    const identity = login ? parse.identityOf(this.identities, login) : null;
    const items = [];
    const add = (label, detail, action) => items.push({ label, detail, action });
    if (login && this.gh.active && !parse.same(this.gh.active, login) && this.gh.accounts.some(a => parse.same(a.login, login))) {
      add(`$(arrow-swap) Switch gh to ${login}`, `gh is signed in as ${this.gh.active}`, () => this.switchGh(login));
    }
    if (login && identity?.email && !parse.same(this.repo.email, identity.email)) {
      add(`$(person) Commit as ${identity.email} in this repo`, `now ${this.repo.email || 'no email'}`, () => this.useIdentity(login));
    }
    if (s?.remote) add('$(repo-push) Push this repo as…', `origin: ${this.repo.remote}`, () => this.pushAs());
    if (login) {
      add(`$(edit) Commit name and email for ${login}…`, identity ? `${identity.name} <${identity.email}>` : 'not set',
        () => this.editIdentity(login));
    }
    if (this.gh.accounts.length > 1) add('$(arrow-swap) Switch gh account…', ghSummary(this.gh), () => this.pickGh());
    add('$(plug) Test SSH hosts', this.hosts().join(', '), () => this.showHosts());
    add('$(sign-in) Sign in another gh account', 'gh auth login, in a terminal', () => this.ghLogin());
    add('$(gear) Open SSH config', SSH_CONFIG, () => this.openSshConfig());
    const pick = await vscode.window.showQuickPick(items, { placeHolder: s?.problems[0] ?? 'GitHub accounts', matchOnDetail: true });
    if (pick) await pick.action();
  }

  async switchGh(login) {
    const r = await run('gh', ['auth', 'switch', '--hostname', 'github.com', '--user', login]);
    if (!r.ok) return void vscode.window.showErrorMessage(`gh auth switch: ${firstLine(r.err)}`);
    await this.refresh({ gh: true });
    vscode.window.showInformationMessage(`gh is signed in as ${login}`);
  }

  async pickGh() {
    const pick = await vscode.window.showQuickPick(
      this.gh.accounts.map(a => ({ label: a.login, description: a.active ? 'active' : a.ok ? '' : 'token refused' })),
      { placeHolder: 'Switch gh to' });
    if (pick) await this.switchGh(pick.label);
  }

  /** Point origin at the SSH alias whose key belongs to the chosen login, then offer its identity and gh. */
  async pushAs() {
    const aliases = Object.entries(this.logins).filter(([, login]) => login);
    if (aliases.length === 0) return void vscode.window.showWarningMessage('No SSH host has a key GitHub accepts: run "Test SSH hosts"');
    const pick = await vscode.window.showQuickPick(
      aliases.map(([alias, login]) => ({ label: login, description: `SSH host ${alias}`, alias })),
      { placeHolder: `Push ${this.state.remote.owner}/${this.state.remote.repo} as` });
    if (!pick) return;
    const url = parse.sshRemote(pick.alias, this.state.remote.owner, this.state.remote.repo);
    if (url !== this.repo.remote) {
      const r = await run('git', ['remote', 'set-url', 'origin', url], this.repo.root);
      if (!r.ok) return void vscode.window.showErrorMessage(`git remote set-url: ${firstLine(r.err)}`);
      vscode.window.showInformationMessage(`origin: ${this.repo.remote} → ${url}`);
    }
    await this.refresh({ gh: true });
    const identity = parse.identityOf(this.identities, pick.label);
    if (!identity) await this.editIdentity(pick.label);
    else if (!parse.same(this.repo.email, identity.email)) await this.useIdentity(pick.label);
  }

  async editIdentity(login) {
    const current = parse.identityOf(this.identities, login) ?? {};
    const name = await vscode.window.showInputBox({ title: `Commit name for ${login}`, value: current.name ?? this.repo?.name ?? '' });
    if (name === undefined) return;
    const email = await vscode.window.showInputBox({
      title: `Commit email for ${login}`,
      value: current.email ?? '',
      validateInput: v => (/^[^\s@]+@[^\s@]+$/.test(v) ? null : 'An email address'),
    });
    if (email === undefined) return;
    const identities = { ...this.identities };
    for (const key of Object.keys(identities)) if (parse.same(key, login)) delete identities[key];
    identities[login] = { name, email };
    await vscode.workspace.getConfiguration('githubAccounts').update('identities', identities, vscode.ConfigurationTarget.Global);
    await this.refresh();
    if (this.state?.login && parse.same(this.state.login, login) && !parse.same(this.repo.email, email)) {
      const yes = await vscode.window.showInformationMessage(`Commit as ${email} in this repo?`, 'Yes');
      if (yes) await this.useIdentity(login);
    }
  }

  /** Set the login's name and email in this repo's own git config (never the global one). */
  async useIdentity(login) {
    const identity = parse.identityOf(this.identities, login);
    for (const [key, value] of [['user.name', identity.name], ['user.email', identity.email]]) {
      if (!value) continue;
      const r = await run('git', ['config', '--local', key, value], this.repo.root);
      if (!r.ok) return void vscode.window.showErrorMessage(`git config ${key}: ${firstLine(r.err)}`);
    }
    await this.refresh();
    vscode.window.showInformationMessage(`Commits in ${path.basename(this.repo.root)} use ${identity.name} <${identity.email}>`);
  }

  async showHosts() {
    const results = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Testing SSH hosts…' }, () => this.testHosts());
    await this.refresh();
    await vscode.window.showQuickPick(
      results.map(r => ({ label: `$(${r.login ? 'pass' : 'error'}) ${r.alias}`, description: r.login ?? r.error })),
      { placeHolder: 'Which GitHub login each SSH host signs in as' });
  }

  ghLogin() {
    const terminal = vscode.window.createTerminal('gh auth login');
    terminal.show();
    terminal.sendText('gh auth login --hostname github.com');
    const done = vscode.window.onDidCloseTerminal(t => {
      if (t === terminal) {
        done.dispose();
        this.refresh({ gh: true });
      }
    });
    this.context.subscriptions.push(done);
  }

  async openSshConfig() {
    try {
      await vscode.window.showTextDocument(vscode.Uri.file(SSH_CONFIG));
    } catch {
      vscode.window.showWarningMessage(`${SSH_CONFIG} doesn't exist yet`);
    }
  }
}

function ghSummary(gh) {
  return gh.accounts.map(a => (a.active ? `${a.login} (active)` : a.login)).join(', ');
}

function activate(context) {
  const accounts = new Accounts(context);
  const refresh = (opts) => accounts.refresh(opts).catch(error => console.error('githubAccounts', error));
  context.subscriptions.push(
    accounts.item,
    vscode.commands.registerCommand('githubAccounts.menu', () => accounts.menu()),
    vscode.commands.registerCommand('githubAccounts.testHosts', () => accounts.showHosts()),
    vscode.commands.registerCommand('githubAccounts.switchGh', () => accounts.readGh(true).then(() => accounts.pickGh())),
    vscode.commands.registerCommand('githubAccounts.pushAs', () => accounts.refresh().then(() => accounts.state?.remote
      ? accounts.pushAs() : vscode.window.showWarningMessage('This folder has no origin remote on GitHub'))),
    vscode.window.onDidChangeActiveTextEditor(() => refresh()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => refresh()),
    vscode.window.onDidChangeWindowState(s => s.focused && refresh({ gh: true })),
    vscode.workspace.onDidChangeConfiguration(e => e.affectsConfiguration('githubAccounts') && refresh()),
  );
  // git config and remotes change outside VS Code too (a terminal, another tool)
  const watcher = vscode.workspace.createFileSystemWatcher('**/.git/config');
  watcher.onDidChange(() => refresh());
  context.subscriptions.push(watcher);
  refresh({ gh: true });
}

function deactivate() {}

module.exports = { activate, deactivate };
