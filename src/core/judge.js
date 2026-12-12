'use strict';
// Comparing a repo's remote, commit identity and gh account against the account it should use.

const { same } = require('./common');
const { serverFor, accountLabel } = require('./providers');
const { parseRemote, repoSlug } = require('./remote');
const { identityFor } = require('./identity');

/**
 * Which account a repo pushes as, which it should use and what disagrees with that.
 * repo: {remote, email, name}. context:
 *   gh: {active, tokenFromEnv}  (gh only counts for github.com)
 *   endpoints: {aliasLowerCase: {alias, server, ok, login}}  (SSH hosts and what `ssh -T` said; ok undefined = untested)
 *   identities: "host/login" -> {name, email};  selfHosted: host -> kind
 * project: {account, host?, name?, email?}, {error} when broken, or null.
 * Returns {remote, server, slug, via, account (pushes as), want (should use), problems}; accounts are {host, login}.
 */
function judge(repo, { gh = {}, endpoints = {}, identities = {}, selfHosted = {} } = {}, project = null) {
  const remote = repo.remote ? parseRemote(repo.remote) : null;
  const result = { remote, server: null, slug: null, via: null, account: null, want: null, problems: [] };
  const problems = result.problems;
  if (project?.error) problems.push(project.error);
  const pinned = project?.account ? { host: project.host ?? null, login: project.account } : null;
  if (!remote) {
    if (pinned) problems.push(`This project uses ${pinned.login}, but it has no remote named origin`);
    return result;
  }
  const endpoint = remote.protocol === 'ssh' ? endpoints[remote.host.toLowerCase()] : null;
  const server = endpoint?.server ?? serverFor(remote.host, selfHosted);
  if (!server) {
    if (pinned) problems.push(`This project uses ${pinned.login}, but origin isn't on a git host this extension knows`);
    return result;
  }
  result.server = server;
  result.slug = repoSlug(server, remote);

  let login = null;
  if (remote.protocol === 'ssh') {
    result.via = `SSH host ${remote.host}`;
    if (endpoint?.login) login = endpoint.login;
    else if (endpoint?.ok === false) {
      problems.push(`Couldn't sign in to ${server.name} through SSH host ${remote.host}: run "Test SSH hosts"`);
    } else if (endpoint?.ok && pinned) {
      problems.push(`SSH host ${remote.host} signs in to an account without a name: name it in "Test SSH hosts"`);
    }
  } else {
    const user = server.kind === 'azure' ? null : remote.user; // an Azure URL's user is the organization
    const ghCredentials = server.host === 'github.com';
    result.via = user ? `HTTPS as ${user}` : `HTTPS (${ghCredentials ? 'gh credentials' : 'credential helper'})`;
    login = user ?? (ghCredentials ? gh.active ?? null : null);
  }
  result.account = login ? { host: server.host, login } : null;
  result.want = pinned ? { host: pinned.host ?? server.host, login: pinned.login } : result.account;
  const want = result.want;
  if (!want) return result;

  if (pinned && !same(want.host, server.host)) {
    problems.push(`This project uses ${accountLabel(want, selfHosted)}, but origin is on ${server.host}`);
  } else if (pinned && login && !same(want.login, login)) {
    problems.push(`This project uses ${want.login}, origin pushes as ${login}`);
  }
  if (same(want.host, 'github.com')) {
    if (gh.tokenFromEnv) problems.push('GH_TOKEN is set in the environment: gh ignores the account switch');
    else if (gh.active && !same(gh.active, want.login)) {
      problems.push(`gh is signed in as ${gh.active}, this ${pinned ? 'project uses' : 'repo pushes as'} ${want.login}`);
    }
  }
  const identity = identityFor(identities, want, project);
  if (identity?.email && !same(repo.email, identity.email)) {
    problems.push(`Commits use ${repo.email || 'no email'}, ${want.login} uses ${identity.email}`);
  }
  if (identity?.name && repo.name !== undefined && repo.name !== identity.name) {
    problems.push(`Commits are by ${repo.name || 'no name'}, ${want.login} uses ${identity.name}`);
  }
  return result;
}

module.exports = { judge };
