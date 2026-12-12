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

/** Accounts `gh auth status` lists for github.com, as [{login, active, ok, scopes}]. */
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
      accounts.push({ host: login[2] || host, login: login[3], active: false, ok: login[1] === 'Logged in to', scopes: [] });
    } else if (accounts.length && /Active account: true/.test(line)) {
      accounts[accounts.length - 1].active = true;
    } else if (accounts.length && /Token scopes:/.test(line)) {
      accounts[accounts.length - 1].scopes = [...line.matchAll(/'([^']+)'/g)].map(m => m[1]);
    }
  }
  return accounts.filter(a => a.host === 'github.com').map(({ host, ...account }) => account);
}

/** The login GitHub greets an SSH key with (`ssh -T`), or null. */
function sshLogin(text) {
  const m = text.match(/Hi ([A-Za-z0-9-]+)!/);
  return m ? m[1] : null;
}

/** The SSH host alias and key file name the setup gives a login. */
function hostAlias(login) {
  return `github-${login.toLowerCase()}`;
}

function keyName(login) {
  return `github_${login.toLowerCase()}`;
}

/** An ssh config block for a login's own key, over port 443 (port 22 is often blocked). */
function hostBlock(alias, identityFile, login) {
  return [
    `# GitHub account ${login} (added by GitHub Accounts)`,
    `Host ${alias}`,
    '  HostName ssh.github.com',
    '  Port 443',
    '  User git',
    `  IdentityFile ${identityFile}`,
    '  IdentitiesOnly yes',
  ].join('\n');
}

/**
 * The ssh config with a block added before its first Host or Match: ssh takes the first value it reads, and a
 * `Host *` earlier in the file would otherwise offer its keys first. Lines before the first Host stay global.
 */
function insertHostBlock(config, block) {
  const lines = config.split('\n');
  const first = lines.findIndex(line => /^\s*(host|match)\b/i.test(line));
  if (first === -1) return `${config}${config && !config.endsWith('\n') ? '\n' : ''}${config ? '\n' : ''}${block}\n`;
  lines.splice(first, 0, ...block.split('\n'), '');
  return lines.join('\n');
}

/** GitHub's private commit email for an account: commits link to it without showing a real address. */
function noreplyEmail(id, login) {
  return `${id}+${login}@users.noreply.github.com`;
}

const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

/** The file in a repo's root that names the account the project uses. */
const PROJECT_FILE = '.github-account';
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;

/** A project file's text as {account, name?, email?}; throws an Error saying what is wrong. */
function parseProject(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${PROJECT_FILE} isn't JSON`);
  }
  if (!data || typeof data !== 'object' || !LOGIN_RE.test(data.account ?? '')) {
    throw new Error(`${PROJECT_FILE} needs "account": a GitHub login`);
  }
  if (data.email !== undefined && !EMAIL_RE.test(data.email)) throw new Error(`${PROJECT_FILE}: "email" isn't an email address`);
  if (data.name !== undefined && (typeof data.name !== 'string' || !data.name.trim())) throw new Error(`${PROJECT_FILE}: "name" is empty`);
  const project = { account: data.account };
  if (data.name) project.name = data.name.trim();
  if (data.email) project.email = data.email;
  return project;
}

/** The project file's text for an account. */
function projectText(account) {
  return `${JSON.stringify({ account }, null, 2)}\n`;
}

/** The commit identity for a login: the project file's name and email first, then the saved identity. */
function identityFor(identities, login, project) {
  const saved = identityOf(identities, login) ?? {};
  const own = project && same(project.account, login) ? project : {};
  const identity = { name: own.name ?? saved.name, email: own.email ?? saved.email };
  return identity.name || identity.email ? identity : null;
}

/**
 * Which account a repo pushes as, which it should use (want: the project file's account, or else the one it
 * pushes as) and what disagrees with that.
 * repo: {remote, email}; gh: {active, tokenFromEnv}; logins: alias -> login; identities: login -> {name, email};
 * project: parseProject's result, {error} when the file is broken, or null without one.
 */
function judge(repo, gh, logins, identities, project = null) {
  const remote = repo.remote ? parseRemote(repo.remote) : null;
  const result = { remote, login: null, want: null, via: null, problems: [] };
  if (project?.error) result.problems.push(project.error);
  const account = project?.account ?? null;
  if (!remote) {
    if (account) result.problems.push(`This project uses ${account}, but it has no GitHub remote named origin`);
    return result;
  }
  const loginFor = Object.fromEntries(Object.entries(logins).map(([k, v]) => [k.toLowerCase(), v]));
  if (remote.protocol === 'ssh') {
    result.via = `SSH host ${remote.host}`;
    result.login = loginFor[remote.host.toLowerCase()] ?? null;
    if (!result.login) {
      if (!(remote.host.toLowerCase() in loginFor)) { // not a GitHub host we know
        if (account) result.problems.push(`This project uses ${account}, but origin isn't on a GitHub SSH host`);
        return result;
      }
      result.problems.push(`Couldn't sign in to GitHub through SSH host ${remote.host}: run "Test SSH hosts"`);
    }
  } else {
    if (!GITHUB_HOSTS.has(remote.host.toLowerCase())) return result;
    result.via = remote.user ? `HTTPS as ${remote.user}` : 'HTTPS (gh credentials)';
    result.login = remote.user ?? gh.active ?? null;
  }
  result.want = account ?? result.login;
  if (account && result.login && !same(account, result.login)) {
    result.problems.push(`This project uses ${account}, origin pushes as ${result.login}`);
  }
  if (gh.tokenFromEnv) result.problems.push('GH_TOKEN is set in the environment: gh ignores the account switch');
  else if (result.want && gh.active && !same(gh.active, result.want)) {
    result.problems.push(`gh is signed in as ${gh.active}, this ${account ? 'project uses' : 'repo pushes as'} ${result.want}`);
  }
  const identity = result.want ? identityFor(identities, result.want, project) : null;
  if (identity?.email && !same(repo.email, identity.email)) {
    result.problems.push(`Commits use ${repo.email || 'no email'}, ${result.want} uses ${identity.email}`);
  }
  if (identity?.name && repo.name !== undefined && repo.name !== identity.name) {
    result.problems.push(`Commits are by ${repo.name || 'no name'}, ${result.want} uses ${identity.name}`);
  }
  return result;
}

function identityOf(identities, login) {
  const key = Object.keys(identities).find(k => same(k, login));
  return key ? identities[key] : null;
}

module.exports = {
  PROJECT_FILE, sshHosts, parseRemote, sshRemote, ghAccounts, sshLogin, parseProject, projectText,
  judge, identityOf, identityFor, same, hostAlias, keyName, hostBlock, insertHostBlock, noreplyEmail,
};
