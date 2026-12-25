'use strict';
// The gh commands the extension runs, on github.com or a GitHub Enterprise server. Results are run()'s.

const os = require('os');
const path = require('path');
const { ghTokenVariables } = require('../core/gh');
const { run } = require('./run');

/** `gh auth status`: every signed-in account on every host, its scopes and which one is active. */
function status() {
  return run('gh', ['auth', 'status']);
}

/** Make a signed-in account ({host, login}) gh's active one on its host. */
function switchTo({ host, login }) {
  return run('gh', ['auth', 'switch', '--hostname', host, '--user', login]);
}

/** An account's token, or '' when gh has none. Only ever handed back to gh through runAs. */
async function token({ host, login }) {
  return (await run('gh', ['auth', 'token', '--hostname', host, '--user', login])).out.trim();
}

/** Run gh as its active account. */
function ghRun(args) {
  return run('gh', args);
}

/** Run gh as an account, without switching the active one; fails when gh has no token for it. */
async function runAs(account, args) {
  const ghToken = await token(account);
  if (!ghToken) return { ok: false, out: '', err: `gh has no token for ${account.login}`, missing: false, timedOut: false };
  return run('gh', args, undefined, { env: { GH_HOST: account.host, [ghTokenVariables(account.host)[0]]: ghToken } });
}

/** The environment variable that makes gh ignore its own accounts for a host, or undefined. */
function tokenVariable(host) {
  return ghTokenVariables(host).find(name => process.env[name]);
}

/** Sign an account out of gh on this computer. */
function logout({ host, login }) {
  return run('gh', ['auth', 'logout', '--hostname', host, '--user', login]);
}

/** gh's config folder, whose hosts.yml changes when accounts are added, removed or switched. */
function configDir() {
  const { GH_CONFIG_DIR, XDG_CONFIG_HOME, AppData } = process.env;
  if (GH_CONFIG_DIR) return GH_CONFIG_DIR;
  if (XDG_CONFIG_HOME) return path.join(XDG_CONFIG_HOME, 'gh');
  if (process.platform === 'win32' && AppData) return path.join(AppData, 'GitHub CLI');
  return path.join(os.homedir(), '.config', 'gh');
}

module.exports = { status, switchTo, logout, configDir, runAs, tokenVariable, run: ghRun };
