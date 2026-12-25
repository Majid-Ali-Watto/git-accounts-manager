'use strict';
// Commit identities (name, email and signing key) per account, saved under "host/login" keys.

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
  if (saved.signingKey) identity.signingKey = saved.signingKey; // never from the repo's file
  return identity.name || identity.email || identity.signingKey ? identity : null;
}

/** An identity as text; either part may be missing: "Mona <mona@example.com>", "Mona" or "<mona@example.com>". */
function identityText(identity) {
  return [identity?.name, identity?.email && `<${identity.email}>`].filter(Boolean).join(' ');
}

/** Whether a repo ({name, email}) commits with something else than an identity; a part the identity lacks never differs. */
function identityDiffers(repo, identity) {
  return Boolean((identity?.email && !same(repo.email, identity.email)) || (identity?.name && repo.name !== identity.name));
}

/** GitHub's private commit email for an account: commits link to it without showing a real address. */
function noreplyEmail(id, login) {
  return `${id}+${login}@users.noreply.github.com`;
}

module.exports = { identityOf, identityFor, identityText, identityDiffers, noreplyEmail };
