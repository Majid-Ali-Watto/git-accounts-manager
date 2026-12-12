'use strict';
// Pure parsing of ssh config, git remotes and gh output: no VS Code and no processes, so `node --test` covers it.

const GITHUB_HOSTS = new Set(['github.com', 'ssh.github.com']);

/** Host aliases in an ssh config that reach GitHub, as [{alias, hostName}]. Include and Match blocks are skipped. */
function sshHosts(text) {
  const hosts = [];
  let current = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^(\S+?)(?:\s*=\s*|\s+)(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'host') {
      current = value.split(/\s+/).filter(alias => !/[*?!]/.test(alias)).map(alias => ({ alias, hostName: null }));
      hosts.push(...current);
    } else if (key === 'match') {
      current = [];
    } else if (key === 'hostname') {
      for (const host of current) host.hostName ??= value; // ssh keeps the first value it reads
    }
  }
  return hosts
    .map(h => ({ alias: h.alias, hostName: h.hostName ?? h.alias }))
    .filter(h => GITHUB_HOSTS.has(h.hostName.toLowerCase()));
}

/**
 * A git remote URL as {protocol: 'ssh'|'https', host, owner, repo, user}, or null when it is not owner/repo shaped.
 * user is the name in an HTTPS URL (https://me@github.com/...): git asks its credential helpers for that user.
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
    path = parsed.pathname;
    if (protocol === 'https' && parsed.username) user = decodeURIComponent(parsed.username);
  }
  const parts = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '').split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { protocol, host, owner: parts[0], repo: parts[1], user };
}

/** The SSH remote URL for owner/repo through a host alias. */
function sshRemote(alias, owner, repo) {
  return `git@${alias}:${owner}/${repo}.git`;
}

/** Accounts `gh auth status` lists for github.com, as [{login, active, ok}]. */
function ghAccounts(text) {
  const accounts = [];
  let host = null;
  for (const line of text.split('\n')) {
    const heading = line.match(/^(\S+)\s*$/);
    if (heading) {
      host = heading[1];
      continue;
    }
    const login = line.match(/(Logged in to|Failed to log in to) (\S+) account (\S+)/);
    if (login) {
      accounts.push({ host: login[2] || host, login: login[3], active: false, ok: login[1] === 'Logged in to' });
    } else if (/Active account: true/.test(line) && accounts.length) {
      accounts[accounts.length - 1].active = true;
    }
  }
  return accounts.filter(a => a.host === 'github.com').map(({ login, active, ok }) => ({ login, active, ok }));
}

/** The login GitHub greets an SSH key with (`ssh -T`), or null. */
function sshLogin(text) {
  const m = text.match(/Hi ([A-Za-z0-9-]+)!/);
  return m ? m[1] : null;
}

const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

/**
 * Which account a repo pushes as and what disagrees with it.
 * repo: {remote, email}; gh: {active, tokenFromEnv}; logins: alias -> login; identities: login -> {name, email}.
 */
function judge(repo, gh, logins, identities) {
  const remote = repo.remote ? parseRemote(repo.remote) : null;
  const result = { remote, login: null, via: null, problems: [] };
  if (!remote) return result;
  const loginFor = Object.fromEntries(Object.entries(logins).map(([k, v]) => [k.toLowerCase(), v]));
  if (remote.protocol === 'ssh') {
    result.via = `SSH host ${remote.host}`;
    result.login = loginFor[remote.host.toLowerCase()] ?? null;
    if (!result.login) {
      if (!(remote.host.toLowerCase() in loginFor)) return result; // not a GitHub host we know
      result.problems.push(`Couldn't sign in to GitHub through SSH host ${remote.host}: run "Test SSH hosts"`);
    }
  } else {
    if (!GITHUB_HOSTS.has(remote.host.toLowerCase())) return result;
    result.via = remote.user ? `HTTPS as ${remote.user}` : 'HTTPS (gh credentials)';
    result.login = remote.user ?? gh.active ?? null;
  }
  if (gh.tokenFromEnv) result.problems.push('GH_TOKEN is set in the environment: gh ignores the account switch');
  else if (result.login && gh.active && !same(gh.active, result.login)) {
    result.problems.push(`gh is signed in as ${gh.active}, this repo pushes as ${result.login}`);
  }
  const identity = result.login ? identityOf(identities, result.login) : null;
  if (identity?.email && !same(repo.email, identity.email)) {
    result.problems.push(`Commits use ${repo.email || 'no email'}, ${result.login} uses ${identity.email}`);
  }
  return result;
}

function identityOf(identities, login) {
  const key = Object.keys(identities).find(k => same(k, login));
  return key ? identities[key] : null;
}

module.exports = { sshHosts, parseRemote, sshRemote, ghAccounts, sshLogin, judge, identityOf, same };
