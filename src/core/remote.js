'use strict';
// git remote URLs: reading the repo path out of them, hiding their secrets, and building SSH ones through a host alias.

const { isLogin, isEmail } = require('./common');
const { configValue } = require('./config');

// User names that say the URL carries a token: known token prefixes, and the fixed names servers pair with a token.
const TOKEN_USER = /^(gh[a-z]_|github_pat_|gl[a-z]+-|ATBB|ATCTT|(x-access-token|x-token-auth|x-bitbucket-api-token-auth|oauth2|gitlab-ci-token)$)/i;
const LONGEST_LOGIN = 39; // GitHub's limit; longer names in a URL are more likely tokens

/** The account name in an HTTPS URL's user part, or null when it is a token or can't be read. */
function urlUser(encoded) {
  let user;
  try {
    user = decodeURIComponent(encoded);
  } catch {
    return null; // a stray %
  }
  return loginOf(user);
}

/** A user name from a URL or a credential, or null when it is a token or anything else that isn't a login. */
function loginOf(user) {
  if (TOKEN_USER.test(user)) return null;
  return isEmail(user) || (isLogin(user) && user.length <= LONGEST_LOGIN) ? user : null;
}

/**
 * A git remote URL as {protocol: 'ssh'|'https', host, path, user}, or null when it has no repo path.
 * path has no leading slash or .git; user is the name in an HTTPS URL (https://me@host/...). token is set when the
 * URL has something else there, which may be a secret and is never returned.
 */
function parseRemote(url) {
  url = url.trim();
  let host, path, protocol;
  let user = null;
  let token = false;
  const scp = url.match(/^(?:[^@/\s]+@)?([^:/\s]+):(?!\/)(.+)$/);
  if (scp) {
    [, host, path] = scp;
    protocol = 'ssh';
  } else {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol === 'ssh:') protocol = 'ssh';
    else if (parsed.protocol === 'https:' || parsed.protocol === 'http:') protocol = 'https';
    else return null;
    host = parsed.hostname;
    path = parsed.pathname; // kept encoded: Azure DevOps SSH paths keep %20 too
    if (protocol === 'https' && (parsed.username || parsed.password)) {
      user = urlUser(parsed.username);
      token = !user;
    }
  }
  path = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  if (path.split('/').length < 2 || path.split('/').some(part => !part)) return null;
  return { protocol, host, path, user, ...(token && { token }) };
}

/** `git remote -v` output as [{name, fetch, pushUrls}]. */
function parseRemotes(text) {
  const remotes = new Map();
  for (const line of text.split('\n')) {
    const m = /^([^\t]+)\t(.*) \((fetch|push)\)/.exec(line);
    if (!m) continue;
    if (!remotes.has(m[1])) remotes.set(m[1], { name: m[1], fetch: '', pushUrls: [] });
    if (m[3] === 'fetch') remotes.get(m[1]).fetch = m[2];
    else remotes.get(m[1]).pushUrls.push(m[2]);
  }
  return [...remotes.values()];
}

/** The remote a plain `git push` uses on a branch, by git's rules; origin, or else the first one, when they name none. */
function pushRemoteName(names, config, branch) {
  const wanted = [branch && configValue(config, `branch.${branch}.pushremote`), configValue(config, 'remote.pushdefault'),
    branch && configValue(config, `branch.${branch}.remote`), 'origin'];
  return wanted.find(name => name && names.includes(name)) ?? names[0] ?? 'origin';
}

/** A remote URL that is safe to show: the user part of an HTTPS one is hidden unless it is only a login. */
function displayRemote(url) {
  const remote = parseRemote(url);
  if (remote?.protocol === 'ssh') return url;
  if (remote?.user && !/^https?:\/\/[^/]*:[^/]*@/i.test(url)) return url;
  return hideCredentials(url);
}

/** Text with the user part of every http(s) URL in it hidden, for messages and the log. */
function hideCredentials(text) {
  return text.replace(/(https?:\/\/)[^\s/]*@/gi, '$1***@').replace(/(https?:\/\/)[^\s/@]*:[^\s@]*@/gi, '$1***@');
}

/**
 * The repo's name on its server: owner/repo (GitLab groups may nest: group/sub/repo), or org/project/repo on
 * Azure DevOps, whose SSH paths are v3/org/project/repo and HTTPS paths org/project/_git/repo. null when unknown.
 */
function repoSlug(server, remote) {
  const parts = remote.path.split('/');
  if (server?.kind !== 'azure') return remote.path;
  if (remote.protocol === 'ssh') return parts[0] === 'v3' && parts.length === 4 ? parts.slice(1).join('/') : null;
  const git = parts.indexOf('_git');
  if (git < 1 || git !== parts.length - 2) return null;
  const legacyOrg = /^([^.]+)\.visualstudio\.com$/i.exec(remote.host)?.[1]; // org.visualstudio.com/[collection/]project
  if (legacyOrg) return `${legacyOrg}/${parts[git - 1]}/${parts[git + 1]}`;
  return git === 2 ? `${parts[0]}/${parts[1]}/${parts[3]}` : null;
}

/** The SSH remote URL for a repo slug through a host alias. */
function sshRemote(server, alias, slug) {
  return server.kind === 'azure' ? `git@${alias}:v3/${slug}` : `git@${alias}:${slug}.git`;
}

module.exports = { parseRemote, loginOf, parseRemotes, pushRemoteName, displayRemote, hideCredentials, repoSlug, sshRemote };
