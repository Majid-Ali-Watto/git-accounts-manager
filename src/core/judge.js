'use strict';
// Comparing a repo's remotes, commit identity, signing and gh account against the account it should use.

const { same } = require('./common');
const { httpsCredential, configAll } = require('./config');
const { wrongCommits } = require('./commits');
const { isGitHub } = require('./gh');
const { identityFor } = require('./identity');
const { t } = require('./l10n');
const { serverFor, accountLabel } = require('./providers');
const { parseRemote, repoSlug } = require('./remote');
const { judgeSigning } = require('./signing');

/**
 * Who a remote URL pushes as: {remote, server, slug, via, login, endpoint, https}. login is null when unknown; https is
 * set for HTTPS URLs without a user, as {key (what `httpsLogins` remembers the answer under), helpers, gh}.
 */
function readRemote(url, { gh = {}, endpoints = {}, selfHosted = {}, httpsLogins = {} }, config = []) {
  const remote = url ? parseRemote(url) : null;
  const endpoint = remote?.protocol === 'ssh' ? endpoints[remote.host.toLowerCase()] : null;
  const server = remote ? endpoint?.server ?? serverFor(remote.host, selfHosted) : null;
  const result = { remote, server, slug: server && repoSlug(server, remote), via: null, login: null, endpoint, https: null };
  if (!server) return result;
  if (remote.protocol === 'ssh') {
    const failed = endpoint?.login && endpoint.ok === false;
    return { ...result, login: endpoint?.login ?? null,
      via: failed ? t('SSH host {0} (last test failed)', remote.host) : t('SSH host {0}', remote.host) };
  }
  if (remote.token) return { ...result, via: t('HTTPS (a token in the URL)') };
  const credential = httpsCredential(config, url);
  const user = (server.kind === 'azure' ? null : remote.user) ?? credential.username; // an Azure URL's user is the organization
  if (user) return { ...result, login: user, via: t('HTTPS as {0}', user) };
  const { helpers } = credential;
  const https = { key: [server.host, ...helpers].join(' '), helpers, gh: credential.gh };
  if (credential.gh) return { ...result, https, login: gh.active?.[server.host] ?? null, via: t('HTTPS (gh credentials)') };
  return { ...result, https, login: httpsLogins[https.key] ?? null,
    via: helpers.length ? t('HTTPS ({0})', helpers.join(', ')) : t('HTTPS (no credential helper)') };
}

/**
 * Which account a repo pushes as, which it should use and what disagrees with that.
 * repo: {remote (the URL its push remote pushes to), remoteName, otherRemotes: [{name, url}], email, name, signing,
 *   commits (not pushed yet), guard, config (parseConfig's)}. context:
 *   gh: {active: {host: login}, tokenVariable: host -> name of the variable that overrides gh, compare: false to skip gh}
 *   endpoints: {aliasLowerCase: {alias, server, ok, login}}  (SSH hosts and what `ssh -T` said; ok undefined = untested)
 *   identities: "host/login" -> {name, email, signingKey};  selfHosted: host -> kind;  httpsLogins: see readRemote
 * project: {account, host?, name?, email?}, {error} when broken, or null.
 * Returns {remote, server, slug, via, https, account (pushes as), want (should use), problems, others (the other
 * remotes, read, with wrong: true on ones that need fixing), signing (judgeSigning's), commits (with a wrong email)}.
 */
function judge(repo, context = {}, project = null) {
  const { gh = {}, identities = {}, selfHosted = {} } = context;
  const { remoteName = 'origin', config = [] } = repo;
  const { remote, server, slug, via, login, endpoint, https } = readRemote(repo.remote, context, config);
  const problems = [];
  const result = { remote, server, slug, via, https, account: null, want: null, problems, others: [], signing: null, commits: [] };
  if (project?.error) problems.push(project.error);
  const pinned = project?.account ? { host: project.host ?? null, login: project.account } : null;
  if (!server) {
    if (pinned) {
      problems.push(remote ? t('This project uses {0}, but {1} isn\'t on a git host this extension knows', pinned.login, remoteName)
        : t('This project uses {0}, but it has no remote named {1}', pinned.login, remoteName));
    }
    return result;
  }
  if (remote.protocol === 'ssh' && !login) {
    if (endpoint?.ok === false) {
      problems.push(t('Couldn\'t sign in to {0} through SSH host {1}: run "Test SSH hosts"', server.name, remote.host));
    } else if (endpoint?.ok && pinned) {
      problems.push(t('SSH host {0} signs in to an account without a name: name it in "Test SSH hosts"', remote.host));
    }
  }
  result.account = login ? { host: server.host, login } : null;
  result.want = pinned ? { host: pinned.host ?? server.host, login: pinned.login } : result.account;
  const { want } = result;
  if (!want) return result;

  if (pinned && !same(want.host, server.host)) {
    problems.push(t('This project uses {0}, but {1} is on {2}', accountLabel(want, selfHosted), remoteName, server.host));
  } else if (pinned && login && !same(want.login, login)) {
    problems.push(t('This project uses {0}, {1} pushes as {2}', want.login, remoteName, login));
  }
  result.others = (repo.otherRemotes ?? []).map(({ name, url }) => {
    const other = readRemote(url, context, config);
    // over HTTPS without a user it is the same gh account or credential as everywhere, and is judged as that
    const wrong = Boolean(pinned && other.login && !other.https && same(other.server.host, want.host) && !same(other.login, want.login));
    if (wrong) problems.push(t('This project uses {0}, {1} pushes as {2}', want.login, name, other.login));
    return { ...other, name, url, wrong };
  });
  if (gh.compare !== false && isGitHub(serverFor(want.host, selfHosted))) {
    const variable = gh.tokenVariable?.(want.host);
    const active = gh.active?.[want.host];
    if (variable) problems.push(t('{0} is set in the environment: gh ignores the account switch', variable));
    else if (active && !same(active, want.login)) {
      problems.push(pinned ? t('gh is signed in as {0}, this project uses {1}', active, want.login)
        : t('gh is signed in as {0}, this repo pushes as {1}', active, want.login));
    }
  }
  const identity = identityFor(identities, want, project);
  if (identity?.email && !same(repo.email, identity.email)) {
    problems.push(t('Commits use {0}, {1} uses {2}', repo.email || t('no email'), want.login, identity.email));
  }
  if (identity?.name && repo.name !== undefined && repo.name !== identity.name) {
    problems.push(t('Commits are by {0}, {1} uses {2}', repo.name || t('no name'), want.login, identity.name));
  }
  result.signing = judgeSigning(repo.signing, want, identity, identities);
  if (result.signing) problems.push(result.signing.problem);
  if (repo.guard === false) problems.push(t('The commit and push guard is on, but it isn\'t in this repo\'s hooks'));
  result.commits = wrongCommits(repo.commits ?? [], identity, { identities, emails: configAll(config, 'user.email') });
  return result;
}

module.exports = { judge, readRemote };
