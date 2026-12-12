'use strict';
// Paths and names shared across the extension.

const os = require('os');
const path = require('path');

const SSH_DIR = path.join(os.homedir(), '.ssh');

module.exports = {
  SSH_DIR,
  SSH_CONFIG: path.join(SSH_DIR, 'config'),
  KNOWN_HOSTS: path.join(SSH_DIR, 'known_hosts'),
  GH_HOST: 'github.com',
  KEY_SCOPE: 'admin:public_key', // lets gh add an SSH key to the account
  SETTINGS: 'gitAccountsManager', // configuration section and command prefix
  LEGACY_SETTINGS: ['gitAccountGuard', 'githubAccounts'], // earlier names' sections, read once to move settings over
};
