'use strict';
// Git hosting providers: which hosts belong to them, how `ssh -T` greets a key, and where SSH keys are added.

const { same } = require('./common');

/** What each kind of server does. greeting captures the login; authenticated matches a greeting without one. */
const KINDS = {
  github: {
    name: 'GitHub', icon: 'github', keyType: 'ed25519',
    greeting: /Hi ([A-Za-z0-9-]+)! You've successfully authenticated/,
    keyPage: host => `https://${host}/settings/ssh/new`,
  },
  gitlab: {
    name: 'GitLab', icon: 'source-control', keyType: 'ed25519',
    greeting: /Welcome to GitLab, @([A-Za-z0-9._-]+)!/,
    keyPage: host => `https://${host}/-/user_settings/ssh_keys`,
  },
  bitbucket: {
    name: 'Bitbucket', icon: 'source-control', keyType: 'ed25519',
    greeting: /logged in as ([A-Za-z0-9_-]+)/,
    authenticated: /authenticated via ssh key/i,
    keyPage: () => 'https://bitbucket.org/account/settings/ssh-keys/',
  },
  azure: {
    name: 'Azure DevOps', icon: 'azure-devops', keyType: 'rsa', // Azure DevOps takes RSA keys only
    authenticated: /shell request failed|shell access is not supported/i,
    keyPage: (host, org) => (org ? `https://dev.azure.com/${encodeURIComponent(org)}/_usersSettings/keys` : 'https://aex.dev.azure.com/'),
  },
  gitea: {
    name: 'Gitea / Forgejo', icon: 'source-control', keyType: 'ed25519',
    greeting: /Hi there, ([A-Za-z0-9._-]+)! You've successfully authenticated/,
    keyPage: host => `https://${host}/user/settings/keys`,
  },
  other: { name: 'Git server', icon: 'server', keyType: 'ed25519', keyPage: null },
};

/** Public servers: host is the web host accounts are named by; ssh lists the host names that reach it over SSH. */
const SERVERS = [
  { host: 'github.com', kind: 'github', prefix: 'github', ssh: ['github.com', 'ssh.github.com'], port443: 'ssh.github.com',
    fingerprints: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints' },
  { host: 'gitlab.com', kind: 'gitlab', prefix: 'gitlab', ssh: ['gitlab.com', 'altssh.gitlab.com'], port443: 'altssh.gitlab.com',
    fingerprints: 'https://docs.gitlab.com/user/gitlab_com/#ssh-host-keys-fingerprints' },
  { host: 'bitbucket.org', kind: 'bitbucket', prefix: 'bitbucket', ssh: ['bitbucket.org', 'altssh.bitbucket.org'],
    port443: 'altssh.bitbucket.org', fingerprints: 'https://bitbucket.org/site/ssh' },
  { host: 'dev.azure.com', kind: 'azure', prefix: 'azure', ssh: ['ssh.dev.azure.com', 'vs-ssh.visualstudio.com'],
    fingerprints: 'https://learn.microsoft.com/en-us/azure/devops/repos/git/use-ssh-keys-to-authenticate' },
  { host: 'codeberg.org', kind: 'gitea', name: 'Codeberg', prefix: 'codeberg', ssh: ['codeberg.org'],
    fingerprints: 'https://docs.codeberg.org/security/ssh-fingerprint/' },
];

/** The kinds a self-hosted server can be, for the setting and the setup. */
const SELF_HOSTED_KINDS = ['github', 'gitlab', 'gitea', 'other'];

/**
 * The server a host name belongs to, as {host, kind, prefix, name, icon, keyType, ...}, or null when it isn't a git
 * host we know. selfHosted maps a host name to its kind (the selfHostedServers setting).
 */
function serverFor(hostName, selfHosted = {}) {
  if (!hostName) return null;
  const h = hostName.toLowerCase();
  const known = SERVERS.find(s => s.host === h || s.ssh.includes(h))
    ?? (h.endsWith('.visualstudio.com') ? SERVERS.find(s => s.kind === 'azure') : null);
  if (known) return { ...KINDS[known.kind], ...known, ssh: [...known.ssh] };
  const kindOf = Object.entries(selfHosted).find(([host]) => same(host, h))?.[1];
  const kind = KINDS[kindOf] ? kindOf : null;
  if (!kind) return null;
  return { ...KINDS[kind], host: h, kind, prefix: h.replace(/[^a-z0-9]+/g, '-'), ssh: [h], selfHosted: true };
}

/** Every host name that reaches a known server over SSH, public and self-hosted. */
function serverSshHosts(selfHosted = {}) {
  return [...SERVERS.flatMap(s => s.ssh), ...Object.keys(selfHosted).map(h => h.toLowerCase())];
}

/** What `ssh -T` through a server said: {ok, login}; login is null when the server doesn't say who it is. */
function parseGreeting(server, text) {
  const m = server?.greeting && text.match(server.greeting);
  if (m) return { ok: true, login: m[1] };
  if (server?.authenticated?.test(text)) return { ok: true, login: null };
  if (server?.kind === 'other' && text.trim()
    && !/denied|refused|timed out|could not resolve|verification failed|closed by|no route/i.test(text)) {
    return { ok: true, login: null };
  }
  return { ok: false, login: null };
}

/** The settings key for an account: "host/login". */
const accountKey = account => `${account.host.toLowerCase()}/${account.login}`;

/** An account from a settings key; a key without a host (from older versions) is a github.com login. */
function parseAccountKey(key) {
  const slash = key.indexOf('/');
  return slash === -1 ? { host: 'github.com', login: key } : { host: key.slice(0, slash), login: key.slice(slash + 1) };
}

/** Whether two accounts are the same login on the same server. */
const sameAccount = (a, b) => Boolean(a && b) && same(a.host, b.host) && same(a.login, b.login);

/** How an account is shown: the login alone on github.com, otherwise "login · GitLab" (or the host name). */
function accountLabel(account, selfHosted = {}) {
  if (!account) return '';
  if (same(account.host, 'github.com')) return account.login;
  const server = serverFor(account.host, selfHosted);
  return `${account.login} · ${server && !server.selfHosted ? server.name : account.host}`;
}

module.exports = {
  KINDS, SERVERS, SELF_HOSTED_KINDS, serverFor, serverSshHosts, parseGreeting,
  accountKey, parseAccountKey, sameAccount, accountLabel,
};
