'use strict';
// The state the extension shows: SSH hosts and the account each signs in as, gh's accounts, and the open repo.

const vscode = require('vscode');
const core = require('./core');
const gh = require('./lib/gh');
const { readAliases } = require('./lib/sshConfig');
const { firstLine } = require('./lib/run');
const { coalesce } = require('./lib/coalesce');
const { activeDir, findRoot, readRepo } = require('./repo');
const { testHosts, testChanged } = require('./hostTests');
const { followProject } = require('./followProject');
const { syncGuard } = require('./guardSync');
const { Memory } = require('./memory');
const { log } = require('./log');
const { SETTINGS } = require('./constants');
const statusBar = require('./ui/statusBar');

const GH_EVERY_MS = 30_000; // `gh auth status` asks GitHub, so it is read at most this often

class Accounts extends Memory {
  constructor(context) {
    super(context);
    this.item = statusBar.create(`${SETTINGS}.menu`);
    this.changed = new vscode.EventEmitter();
    this.onDidChange = this.changed.event; // fires after every refresh, for the views
    this.gh = { loaded: false, accounts: [], active: {}, error: '' }; // active: host -> login
    this.ghAt = 0; // when gh was last read; 0 reads it at the next refresh
    this.repo = null; // readRepo's
    this.state = null; // core.judge result
    this.endpoints = {}; // lower-case alias -> {alias, server, explicit, ok, login}
    this.testing = new Set(); // lower-case aliases being tested
    this.checkHosts = true; // compare every tested host's key with the one it had, at the next refresh
    this.failedSwitch = null; // see followProject
    this.keepGh = new Map(); // repo root -> gh's account ({host, login}) the user went back to with Undo there
    /** Read the repo again and show it; quick, since it asks no server. */
    this.update = coalesce(() => this.loadRepo());
    this.loadGhOnce = coalesce(() => this.loadGh());
    this.repoLoaded = new Promise(resolve => { this.markRepoLoaded = resolve; }); // for the views' first rows
    this.ghLoaded = new Promise(resolve => { this.markGhLoaded = resolve; });
  }

  get settings() {
    return vscode.workspace.getConfiguration(SETTINGS);
  }

  /** Commit name, email and signing key saved per account ("host/login"), from the user settings. */
  get identities() {
    return this.settings.get('identities', {});
  }

  /** Self-hosted servers (host -> kind): GitHub Enterprise ones gh is signed in to, and the settings' without bad entries. */
  get selfHosted() {
    const entries = Object.entries(this.settings.get('selfHostedServers', {}) ?? {});
    return {
      ...Object.fromEntries(this.gh.accounts.filter(a => a.host !== 'github.com' && core.isHost(a.host)).map(a => [a.host.toLowerCase(), 'github'])),
      ...Object.fromEntries(entries.filter(([host, kind]) => core.isHost(host) && core.SELF_HOSTED_KINDS.includes(kind))
        .map(([host, kind]) => [host.toLowerCase(), kind])),
    };
  }

  /**
   * Read every SSH host that reaches a known git server: the ssh config's aliases (Includes followed) and the
   * servers' own host names, with what the last test said about each.
   */
  loadEndpoints() {
    const { selfHosted, probes } = this;
    const list = readAliases()
      .map(({ alias, hostName }) => ({ alias, server: core.serverFor(hostName, selfHosted), explicit: true }))
      .filter(e => e.server);
    for (const host of core.serverSshHosts(selfHosted)) {
      if (!list.some(e => core.same(e.alias, host))) list.push({ alias: host, server: core.serverFor(host, selfHosted), explicit: false });
    }
    this.endpoints = Object.fromEntries(list.map(e => [e.alias.toLowerCase(), { ...e, ...probes[e.alias.toLowerCase()] }]));
    return this.endpoints;
  }

  /** `ssh -T` hosts (all worth testing by default) and remember which account each signs in as. */
  testHosts(aliases) {
    return testHosts(this, aliases);
  }

  /** Read gh's accounts when they are older than GH_EVERY_MS, or always with force (after something changed them). */
  async readGh(force = false) {
    if (force) await this.loadGhOnce();
    else if (Date.now() - this.ghAt >= GH_EVERY_MS) await this.loadGhOnce({ join: true });
  }

  async loadGh() {
    this.ghAt = Date.now(); // before asking, so a change meanwhile (ghChanged) isn't missed
    const r = await gh.status();
    const accounts = core.ghAccounts(r.out + r.err);
    // no answer in time says nothing about the accounts, so the ones known before stay
    this.gh = r.timedOut ? { ...this.gh, loaded: true, error: core.t('gh didn\'t answer in time') } : {
      loaded: true,
      accounts,
      active: Object.fromEntries(accounts.filter(a => a.active).map(a => [a.host, a.login])),
      missing: r.missing,
      error: r.missing ? core.t('gh is not installed') : accounts.length ? '' : firstLine(r.err),
    };
    if (this.gh.error && !r.missing) log.warn(`gh auth status: ${this.gh.error}`);
    this.markGhLoaded();
  }

  /** gh's own files changed: read it at the next refresh. */
  ghChanged() {
    this.ghAt = 0;
  }

  /** The ssh config or a key changed: check every tested host at the next refresh. */
  sshChanged() {
    this.checkHosts = true;
  }

  async loadRepo() {
    try {
      let dir;
      do { // again when the editor moved to another folder meanwhile
        dir = activeDir();
        const root = await findRoot(this.repo?.root);
        this.repo = root && await readRepo(this.settings.get('folderAccounts', {}), root);
      } while (activeDir() !== dir);
      this.judge();
    } finally {
      this.markRepoLoaded();
    }
  }

  /** core.judge for a repo with everything known now; compareGh: false leaves out gh, which only follows the open repo. */
  judgeRepo(repo, { compareGh = true } = {}) {
    return core.judge(repo, {
      gh: { active: this.gh.active, tokenVariable: gh.tokenVariable, compare: compareGh },
      endpoints: this.endpoints, identities: this.identities, selfHosted: this.selfHosted,
      httpsLogins: this.httpsLogins,
    }, repo.project);
  }

  /** Compare the open repo with the accounts and show the result. */
  judge() {
    this.loadEndpoints();
    this.state = this.repo ? this.judgeRepo(this.repo) : null;
    statusBar.render(this.item, this);
    this.changed.fire();
  }

  /** Show the repo at once, then ask gh (which asks GitHub and can take seconds) and show what that changed. */
  async refresh({ gh: readGh = false } = {}) {
    await this.update();
    const before = this.gh;
    await this.readGh(readGh);
    if (this.gh !== before) this.judge();
    testChanged(this).catch(error => log.error(error));
    syncGuard(this).catch(error => log.error(error));
    await followProject(this);
  }

  /** Refresh when the active editor is in another repo than the one shown. */
  async refreshIfMoved() {
    const dir = activeDir();
    if (!dir || dir === this.checkedDir) return;
    this.checkedDir = dir;
    if ((await findRoot()) !== (this.repo?.root ?? null)) await this.refresh();
  }

  /** The same accounts with another repo as the open one, so every action can work on it; for the workspace's repos. */
  async forRepo(root) {
    const scope = Object.create(this);
    scope.update = async () => {
      scope.repo = await readRepo(this.settings.get('folderAccounts', {}), root);
      scope.state = this.judgeRepo(scope.repo, { compareGh: this.repo?.root === root });
    };
    scope.refresh = async options => {
      await this.refresh(options);
      await scope.update();
      await syncGuard(scope);
    };
    await scope.update();
    return scope;
  }

  /** Accounts this laptop can push as, as [{host, login}]: hosts that signed in, and gh's accounts. */
  knownAccounts() {
    const all = [
      ...Object.values(this.endpoints).filter(e => e.login).map(e => ({ host: e.server.host, login: e.login })),
      ...this.gh.accounts.map(({ host, login }) => ({ host, login })),
    ];
    return all.filter((a, i) => all.findIndex(b => core.sameAccount(a, b)) === i);
  }

  /** gh's entry for an account, or undefined when gh isn't signed in to it. */
  ghAccount(account) {
    return this.gh.accounts.find(a => core.sameAccount(a, account));
  }

  /** The SSH host alias whose key signs in as an account (an alias from the ssh config first), or undefined. */
  aliasFor(account) {
    const matches = Object.values(this.endpoints)
      .filter(e => e.login && core.sameAccount({ host: e.server.host, login: e.login }, account));
    return (matches.find(e => e.explicit && e.ok) ?? matches.find(e => e.explicit) ?? matches[0])?.alias;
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
