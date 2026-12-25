'use strict';
// glab and az keep one sign-in each, but read another config folder when an environment variable names it. Each account
// gets a folder of its own, and terminals in its repos get the variable.

const fs = require('fs');
const path = require('path');
const { isLogin, isHost } = require('../core/common');
const { DATA_DIR } = require('../constants');

/** By kind of server: the program, its variable, and how to sign in and check it. */
const TOOLS = {
  gitlab: { cmd: 'glab', variable: 'GLAB_CONFIG_DIR', signIn: host => ['auth', 'login', '--hostname', host] },
  azure: { cmd: 'az', variable: 'AZURE_CONFIG_DIR', signIn: () => ['login', '--allow-no-subscriptions'] },
};
const DONE = '.signed-in'; // made after a sign-in that worked, so a half-made folder is never used

/** An account's config folder for its server's program, or null when there is none for that kind of server. */
function profileDir(server, account) {
  const tool = TOOLS[server?.kind];
  if (!tool || !isHost(account.host) || !isLogin(account.login)) return null;
  return path.join(DATA_DIR, tool.cmd, account.host.toLowerCase(), account.login.toLowerCase());
}

const isSignedIn = (server, account) => fs.existsSync(path.join(profileDir(server, account) ?? '', DONE));

const markSignedIn = (server, account) => fs.writeFileSync(path.join(profileDir(server, account), DONE), '');

/** The variables for an account's terminals: its own folder where it signed in, nothing otherwise. */
function terminalEnv(server, account) {
  return account && isSignedIn(server, account) ? { [TOOLS[server.kind].variable]: profileDir(server, account) } : {};
}

module.exports = { TOOLS, profileDir, isSignedIn, markSignedIn, terminalEnv };
