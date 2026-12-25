'use strict';
// Paths and names shared across the extension.

const os = require('os');
const path = require('path');

// what the extension keeps for programs outside VS Code: git includes for folder rules, and glab and az sign-ins
const DATA_DIR = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'git-accounts-manager');
const SSH_DIR = path.join(os.homedir(), '.ssh');

module.exports = {
  DATA_DIR,
  SSH_DIR,
  SSH_CONFIG: path.join(SSH_DIR, 'config'),
  KNOWN_HOSTS: path.join(SSH_DIR, 'known_hosts'),
  KEY_SCOPE: 'admin:public_key', // lets gh add an SSH key to the account
  SETTINGS: 'gitAccountsManager', // configuration section and command prefix
};
