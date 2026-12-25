'use strict';
// What is remembered between sessions, in VS Code's global state.

const PROBES = 'sshProbes'; // lower-case alias -> {ok, login, stamp} from the last `ssh -T`
const HTTPS_LOGINS = 'httpsLogins'; // judge's https.key -> the login git's credential helper answered with
const OWNERS = 'ownerAccounts'; // "host/owner" -> "host/login" chosen for a repo of that owner

const OWN_SAVE_MS = 5000; // see recall()

/** The part of Accounts that is remembered. */
class Memory {
  constructor(context) {
    this.context = context;
    this.saved = new Map(); // key -> {value, until} of this window's last save
  }

  /**
   * VS Code sends every saved value back, some 100 ms later, so after two quick saves globalState has the first one
   * again for a moment. This window's own last save counts until that is over; later, other windows' saves do too.
   */
  recall(key) {
    const own = this.saved.get(key);
    return own && Date.now() < own.until ? own.value : this.context.globalState.get(key, {});
  }

  save(key, value) {
    this.saved.set(key, { value, until: Date.now() + OWN_SAVE_MS });
    return this.context.globalState.update(key, value);
  }

  get probes() {
    return this.recall(PROBES);
  }

  /** The account chosen before for each owner of repos; see core.suggestAccount. */
  get owners() {
    return this.recall(OWNERS);
  }

  /** What git's credential helper answered; see actions/httpsAccount.js. */
  get httpsLogins() {
    return this.recall(HTTPS_LOGINS);
  }

  setProbes(probes) {
    return this.save(PROBES, probes);
  }

  /** Name the account a host signs in as (for servers whose greeting doesn't say). */
  async remember(alias, login) {
    const key = alias.toLowerCase();
    await this.setProbes({ ...this.probes, [key]: { ...this.probes[key], ok: true, login } });
    this.loadEndpoints();
  }

  /** Forget what a host signs in as, until it is tested again. */
  async forget(alias) {
    const { [alias.toLowerCase()]: _, ...probes } = this.probes;
    await this.setProbes(probes);
  }

  rememberHttps(key, login) {
    return this.save(HTTPS_LOGINS, { ...this.httpsLogins, [key]: login });
  }

  setOwners(owners) {
    return this.save(OWNERS, owners);
  }
}

module.exports = { Memory };
