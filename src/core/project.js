'use strict';
// The project account: a .git-account file in a repo's root, or a folder rule from the settings.

const path = require('path');
const { isLogin, isEmail, isHost, hasControl } = require('./common');
const { t } = require('./l10n');
const { parseAccountKey } = require('./providers');

const PROJECT_FILE = '.git-account';

/** A project object ({account, host?, name?, email?}) checked; throws an Error saying what is wrong. */
function checkProject(data, where) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !isLogin(data.account)) {
    throw new Error(t('{0} needs "account": a login', where));
  }
  if (data.host !== undefined && !isHost(data.host)) throw new Error(t('{0}: "host" isn\'t a host name like gitlab.com', where));
  if (data.email !== undefined && !isEmail(data.email)) throw new Error(t('{0}: "email" isn\'t an email address', where));
  if (data.name !== undefined && (typeof data.name !== 'string' || !data.name.trim())) throw new Error(t('{0}: "name" is empty', where));
  if (hasControl(data.name ?? '')) throw new Error(t('{0}: "name" has a control character', where));
  const project = { account: data.account };
  if (data.host) project.host = data.host.toLowerCase();
  if (data.name) project.name = data.name.trim();
  if (data.email) project.email = data.email;
  return project;
}

/** A project file's text as {account, host?, name?, email?}; throws an Error saying what is wrong. */
function parseProject(text, file = PROJECT_FILE) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(t('{0} isn\'t JSON', file));
  }
  return checkProject(data, file);
}

/** The project file's text for an account ({host, login}), keeping a name or email already in the file. */
function projectText(account, old = {}) {
  return `${JSON.stringify({ account: account.login, host: account.host, name: old.name, email: old.email }, null, 2)}\n`;
}

/** A folder rule's value ("login", "host/login" or an object like the project file) as a project, or {error}. */
function ruleProject(value, folder) {
  try {
    const data = typeof value === 'string' ? (({ host, login }) => ({ host, account: login }))(parseAccountKey(value)) : value;
    return checkProject(data, t('Folder rule for {0}', folder));
  } catch (error) {
    return { error: error.message };
  }
}

/**
 * The folder rule (folderAccounts setting) that covers a repo root: the longest folder containing it wins.
 * Returns ruleProject's result with {folder}, or null.
 */
function folderProject(rules, root, home) {
  const comparable = file => (process.platform === 'win32' ? file.toLowerCase() : file);
  const expand = folder => comparable(path.resolve(folder.replace(/^~(?=$|[\\/])/, home)));
  const repo = comparable(root);
  const match = Object.keys(rules ?? {})
    .map(folder => ({ folder, full: expand(folder) }))
    .filter(({ full }) => repo === full || repo.startsWith(full.endsWith(path.sep) ? full : full + path.sep))
    .sort((a, b) => b.full.length - a.full.length)[0];
  return match ? { ...ruleProject(rules[match.folder], match.folder), folder: match.folder } : null;
}

module.exports = { PROJECT_FILE, parseProject, projectText, ruleProject, folderProject };
