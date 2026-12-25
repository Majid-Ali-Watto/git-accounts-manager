'use strict';
// Which account a repo without a project account probably belongs to, from who owns it.

const { same } = require('./common');
const { parseAccountKey, sameAccount } = require('./providers');

/** The key an owner's account is remembered under: "github.com/acme-corp". */
const ownerKey = (server, slug) => `${server.host}/${slug.split('/')[0]}`.toLowerCase();

/**
 * The account to suggest for a repo, as {account, owner}, or null: the one chosen before for another repo of the same
 * owner (owners: ownerKey -> "host/login"), or the known account that is the owner itself.
 */
function suggestAccount({ server, slug } = {}, known, owners = {}) {
  if (!server || !slug) return null;
  const owner = slug.split('/')[0];
  const learnt = owners[ownerKey(server, slug)];
  const account = learnt ? known.find(a => sameAccount(a, parseAccountKey(learnt)))
    : known.find(a => same(a.host, server.host) && same(a.login, owner));
  return account ? { account, owner } : null;
}

module.exports = { ownerKey, suggestAccount };
