'use strict';
// Commit identities (name and email) per account, saved under "host/login" keys.

const { same } = require('./common');
const { parseAccountKey, sameAccount } = require('./providers');

/** The identity saved for an account ({host, login}), or null. Keys without a host are github.com logins. */
function identityOf(identities, account) {
  const key = Object.keys(identities ?? {}).find(k => sameAccount(parseAccountKey(k), account));
  return key ? identities[key] : null;
}

/** The commit identity for an account: the project's name and email first (when it names that account), then the saved one. */
function identityFor(identities, account, project) {
  if (!account) return null;
  const saved = identityOf(identities, account) ?? {};
  const own = project && same(project.account, account.login) && (!project.host || same(project.host, account.host)) ? project : {};
  const identity = { name: own.name ?? saved.name, email: own.email ?? saved.email };
  return identity.name || identity.email ? identity : null;
}

/** GitHub's private commit email for an account: commits link to it without showing a real address. */
function noreplyEmail(id, login) {
  return `${id}+${login}@users.noreply.github.com`;
}

module.exports = { identityOf, identityFor, noreplyEmail };
