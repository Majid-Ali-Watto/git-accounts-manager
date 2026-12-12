'use strict';
// The state the extension shows: SSH hosts and the account each signs in as, gh's accounts, and the open repo.

const vscode = require('vscode');
const path = require('path');
const core = require('./core');
const gh = require('./lib/gh');
const ssh = require('./lib/ssh');
const { readAliases } = require('./lib/sshConfig');
const { firstLine } = require('./lib/run');
const { readRepo } = require('./repo');
const { SETTINGS } = require('./constants');
const statusBar = require('./ui/statusBar');

const GH_EVERY_MS = 30_000; // `gh auth status` asks GitHub, so it is read at most this often
const PROBES = 'sshProbes'; // global state: lower-case alias -> {ok, login} from the last `ssh -T`

class Accounts {
  constructor(context) {
    this.context = context;
    this.item = statusBar.create(`${SETTINGS}.menu`);
    this.changed = new vscode.EventEmitter();
    this.onDidChange = this.changed.event; // fires after every refresh, for the accounts view
    this.gh = { accounts: [], active: null, at: 0, error: '' };
    this.repo = null; // {root, remote, email, name, project}
    this.state = null; // core.judge result
    this.endpoints = {}; // lower-case alias -> {alias, server, explicit, ok, login}
    this.testing = new Set(); // lower-case aliases being tested
  }

  get probes() {
    return this.context.globalState.get(PROBES, {});
  }

  get settings() {
    return vscode.workspace.getConfiguration(SETTINGS);
  }

  /** Commit name and email saved per account ("host/login"), from the user settings. */
  get identities() {
    return this.settings.get('identities', {});
  }

  /** Self-hosted servers from the settings (host -> kind), with bad entries left out. */
  get selfHosted() {
    const entries = Object.entries(this.settings.get('selfHostedServers', {}) ?? {});
    return Object.fromEntries(entries.filter(([host, kind]) => core.isHost(host) && core.SELF_HOSTED_KINDS.includes(kind))
      .map(([host, kind]) => [host.toLowerCase(), kind]));
  }

  /**
   * Read every SSH host that reaches a known git server: the ssh config's aliases (Includes followed) and the
   * servers' own host names, with what the last test said about each.
   */
  loadEndpoints() {
    const selfHosted = this.selfHosted;
    const probes = this.probes;
    const list = readAliases()
      .map(({ alias, hostName }) => ({ alias, server: core.serverFor(hostName, selfHosted), explicit: true }))
      .filter(e => e.server);
    for (const host of core.serverSshHosts(selfHosted)) {
      if (!list.some(e => core.same(e.alias, host))) list.push({ alias: host, server: core.serverFor(host, selfHosted), explicit: false });
    }
    this.endpoints = Object.fromEntries(list.map(e => [e.alias.toLowerCase(), { ...e, ...probes[e.alias.toLowerCase()] }]));
    return this.endpoints;
  }

  /** The hosts worth testing: aliases in the ssh config, github.com, and any host tested before. */
  testTargets() {
    const probes = this.probes;
    return Object.values(this.loadEndpoints())
      .filter(e => e.explicit || e.alias === 'github.com' || probes[e.alias.toLowerCase()])
      .map(e => e.alias);
  }

  /**
   * Ask each host which account its key signs in as, and remember it. A failed test keeps the account learnt
   * before (a key with a passphrase fails until the ssh-agent has it), and a server that doesn't say who you are
   * keeps the name you gave the account.
   */
  async testHosts(aliases = this.testTargets()) {
    const endpoints = this.loadEndpoints();
    const keys = aliases.map(a => a.toLowerCase());
    keys.forEach(k => this.testing.add(k));
    try {
      const results = await Promise.all(aliases.map(async alias => {
        const endpoint = endpoints[alias.toLowerCase()];
        if (!endpoint) return { alias, ok: false, login: null, error: 'not a git host this extension knows' };
        return { alias, server: endpoint.server, ...(await ssh.probe(alias, endpoint.server)) };
      }));
      const before = this.probes;
      const next = { ...before };
      for (const r of results) {
        const key = r.alias.toLowerCase();
        const old = before[key];
        if (r.login) next[key] = { ok: true, login: r.login };
        else if (r.ok) next[key] = { ok: true, login: old?.login ?? null };
        else next[key] = old?.login ? old : { ok: false, login: null };
      }
      await this.context.globalState.update(PROBES, next);
      this.loadEndpoints();
      return results.map(r => ({
        ...r, greeted: r.login, login: next[r.alias.toLowerCase()].login, before: !r.ok && before[r.alias.toLowerCase()]?.login,
      }));
    } finally {
      keys.forEach(k => this.testing.delete(k));
    }
  }

  /** Name the account a host signs in as (for servers whose greeting doesn't say). */
  async remember(alias, login) {
    await this.context.globalState.update(PROBES, { ...this.probes, [alias.toLowerCase()]: { ok: true, login } });
    this.loadEndpoints();
  }

  async readGh(force = false) {
    if (!force && Date.now() - this.gh.at < GH_EVERY_MS) return;
    const r = await gh.status();
    const accounts = core.ghAccounts(r.out + r.err);
    this.gh = {
      accounts,
      active: accounts.find(a => a.active)?.login ?? null,
      at: Date.now(),
      missing: r.missing,
      error: r.missing ? 'gh is not installed' : accounts.length ? '' : firstLine(r.err),
    };
  }

  async refresh({ gh: readGh = false } = {}) {
    await this.readGh(readGh);
    this.repo = await readRepo(this.settings.get('folderAccounts', {}));
    const endpoints = this.loadEndpoints();
    this.state = this.repo ? core.judge(this.repo, {
      gh: { active: this.gh.active, tokenFromEnv: Boolean(process.env.GH_TOKEN) },
      endpoints, identities: this.identities, selfHosted: this.selfHosted,
    }, this.repo.project) : null;
    statusBar.render(this.item, this);
    this.changed.fire();
    this.testUntested();
    await this.followProject();
  }

  /** On the first run, or in a repo whose SSH host was never tested, test in the background and show the result. */
  testUntested() {
    const probes = this.probes;
    const host = this.state?.remote?.protocol === 'ssh' ? this.state.remote.host.toLowerCase() : null;
    const aliases = Object.keys(probes).length === 0 ? this.testTargets()
      : host && this.endpoints[host] && !probes[host] ? [host] : [];
    const fresh = aliases.filter(a => !this.testing.has(a.toLowerCase()));
    if (fresh.length) this.testHosts(fresh).then(() => this.refresh()).catch(error => console.error(SETTINGS, error));
  }

  /** gh is one setting for the whole laptop: in a GitHub project, switch it to the project's account on focus. */
  async followProject() {
    const want = this.state?.want;
    if (!this.repo?.project?.account || !want || !core.same(want.host, 'github.com')) return;
    const account = want.login;
    if (!this.settings.get('switchGhForProject', true) || !vscode.window.state.focused || process.env.GH_TOKEN) return;
    if (!this.gh.active || core.same(this.gh.active, account)) return;
    if (!this.gh.accounts.some(a => a.ok && core.same(a.login, account))) return; // the menu offers to sign in
    const attempt = `${account}<-${this.gh.active}`;
    if (this.failedSwitch === attempt) return; // don't repeat an error on every focus
    const r = await gh.switchTo(account);
    if (!r.ok) {
      this.failedSwitch = attempt;
      return void vscode.window.showErrorMessage(`gh auth switch to ${account}: ${firstLine(r.err)}`);
    }
    this.failedSwitch = null;
    vscode.window.setStatusBarMessage(`gh switched to ${account} for ${path.basename(this.repo.root)}`, 4000);
    await this.refresh({ gh: true });
  }

  /** Accounts this laptop can push as, as [{host, login}]: hosts that signed in, and gh's accounts. */
  knownAccounts() {
    const all = [
      ...Object.values(this.endpoints).filter(e => e.login).map(e => ({ host: e.server.host, login: e.login })),
      ...this.gh.accounts.map(a => ({ host: 'github.com', login: a.login })),
    ];
    return all.filter((a, i) => all.findIndex(b => core.sameAccount(a, b)) === i);
  }

  /** The SSH host alias whose key signs in as an account (an alias from the ssh config first), or undefined. */
  aliasFor(account) {
    const matches = Object.values(this.endpoints)
      .filter(e => e.login && core.sameAccount({ host: e.server.host, login: e.login }, account));
    return (matches.find(e => e.explicit) ?? matches[0])?.alias;
  }

  /** The commit identity an account uses in the open repo (the project's own name and email win). */
  identityFor(account) {
    return core.identityFor(this.identities, account, this.repo?.project);
  }

  label(account) {
    return core.accountLabel(account, this.selfHosted);
  }

  serverOf(account) {
    return core.serverFor(account.host, this.selfHosted);
  }
}

module.exports = { Accounts };
