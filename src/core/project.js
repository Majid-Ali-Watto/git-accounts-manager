'use strict';
// The project account: a .git-account file in a repo's root, or a folder rule from the settings.

const path = require('path');
const { isLogin, isEmail, isHost, hasControl } = require('./common');
const { parseAccountKey } = require('./providers');

const PROJECT_FILE = '.git-account';
const LEGACY_PROJECT_FILES = ['.github-account']; // read, never written

/** A project object ({account, host?, name?, email?}) checked; throws an Error saying what is wrong. */
function checkProject(data, where) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !isLogin(data.account)) {
    throw new Error(`${where} needs "account": a login`);
  }
  if (data.host !== undefined && !isHost(data.host)) throw new Error(`${where}: "host" isn't a host name like gitlab.com`);
  if (data.email !== undefined && !isEmail(data.email)) throw new Error(`${where}: "email" isn't an email address`);
  if (data.name !== undefined && (typeof data.name !== 'string' || !data.name.trim())) throw new Error(`${where}: "name" is empty`);
  if (hasControl(data.name ?? '')) throw new Error(`${where}: "name" has a control character`);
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
    throw new Error(`${file} isn't JSON`);
  }
  return checkProject(data, file);
}

/** The project file's text for an account ({host, login}), keeping a name or email already in the file. */
function projectText(account, old = {}) {
  const { account: _, host: __, ...rest } = old;
  return `${JSON.stringify({ account: account.login, host: account.host, ...rest }, null, 2)}\n`;
}

/**
 * The folder rule (folderAccounts setting) that covers a repo root: the longest folder containing it wins.
 * A rule's value is "login", "host/login" or an object like the project file. Returns the project with
 * {folder}, {error, folder} when the rule is broken, or null.
 */
function folderProject(rules, root, home) {
  const expand = folder => path.resolve(folder.replace(/^~(?=$|[\\/])/, home));
  const match = Object.keys(rules ?? {})
    .map(folder => ({ folder, full: expand(folder) }))
    .filter(({ full }) => root === full || root.startsWith(full.endsWith(path.sep) ? full : full + path.sep))
    .sort((a, b) => b.full.length - a.full.length)[0];
  if (!match) return null;
  const value = rules[match.folder];
  const where = `Folder rule for ${match.folder}`;
  try {
    const data = typeof value === 'string' ? (({ host, login }) => ({ host, account: login }))(parseAccountKey(value)) : value;
    return { ...checkProject(data, where), folder: match.folder };
  } catch (error) {
    return { error: error.message, folder: match.folder };
  }
}

module.exports = { PROJECT_FILE, LEGACY_PROJECT_FILES, parseProject, projectText, folderProject };
