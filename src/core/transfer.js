'use strict';
// Moving accounts to another computer: a JSON file without keys, tokens or passwords.

const { isLogin, isEmail, isHost, hasControl } = require('./common');
const { t } = require('./l10n');
const { SELF_HOSTED_KINDS, parseAccountKey, sameAccount } = require('./providers');
const { ruleProject } = require('./project');
const { isSigningKey } = require('./signing');

const APP = 'git-accounts-manager';

/** The export file's text. accounts are [{host, login, alias?}]; the rest are the settings of the same names. */
function exportText({ accounts, identities, selfHostedServers, folderAccounts, ownerAccounts }) {
  return `${JSON.stringify({ app: APP, version: 1, accounts, identities, selfHostedServers, folderAccounts, ownerAccounts }, null, 2)}\n`;
}

const isAccountKey = key => {
  const { host, login } = parseAccountKey(key);
  return isHost(host) && isLogin(login);
};
const isPart = (value, check) => value === undefined || check(value);
const isIdentity = i => i && typeof i === 'object' && isPart(i.email, isEmail) && isPart(i.signingKey, isSigningKey)
  && isPart(i.name, name => typeof name === 'string' && name.trim() !== '' && !hasControl(name));
const isFolder = folder => /^(~|\/|[A-Za-z]:[\\/])/.test(folder) && !hasControl(folder);

/** An export file's content, with every entry checked and the bad ones left out; throws when it isn't such a file. */
function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (data?.app !== APP || data.version !== 1) throw new Error(t('That isn\'t a file exported by Git Accounts Manager'));
  const entries = (value, check) => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).filter(([k, v]) => check(k, v)));
  return {
    accounts: (Array.isArray(data.accounts) ? data.accounts : []).filter(a => isHost(a?.host) && isLogin(a?.login))
      .map(({ host, login }) => ({ host: host.toLowerCase(), login })),
    identities: Object.fromEntries(Object.entries(entries(data.identities, (key, i) => isAccountKey(key) && isIdentity(i)))
      .map(([key, { name, email, signingKey }]) => [key, JSON.parse(JSON.stringify({ name, email, signingKey }))])),
    selfHostedServers: entries(data.selfHostedServers, (host, kind) => isHost(host) && SELF_HOSTED_KINDS.includes(kind)),
    folderAccounts: entries(data.folderAccounts, (folder, rule) => isFolder(folder) && !ruleProject(rule, folder).error),
    ownerAccounts: entries(data.ownerAccounts, (owner, key) => /^[^/\s]+\/[^/\s]+$/.test(owner) && typeof key === 'string' && isAccountKey(key)),
  };
}

/** What an import adds to an object setting: entries that aren't there yet. What is already set stays. */
function newEntries(current, imported, sameKey = (a, b) => a === b) {
  return Object.fromEntries(Object.entries(imported).filter(([key]) => !Object.keys(current ?? {}).some(k => sameKey(k, key))));
}

const sameAccountKey = (a, b) => sameAccount(parseAccountKey(a), parseAccountKey(b));

module.exports = { exportText, parseImport, newEntries, sameAccountKey };
