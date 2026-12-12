'use strict';
// git remote URLs: reading the repo path out of them and building SSH ones through a host alias.

/**
 * A git remote URL as {protocol: 'ssh'|'https', host, path, user}, or null when it has no repo path.
 * path has no leading slash or .git; user is the name in an HTTPS URL (https://me@host/...).
 */
function parseRemote(url) {
  url = url.trim();
  let host, path, protocol;
  let user = null;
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
    if (protocol === 'https' && parsed.username) user = decodeURIComponent(parsed.username);
  }
  path = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  if (path.split('/').length < 2 || path.split('/').some(part => !part)) return null;
  return { protocol, host, path, user };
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

module.exports = { parseRemote, repoSlug, sshRemote };
