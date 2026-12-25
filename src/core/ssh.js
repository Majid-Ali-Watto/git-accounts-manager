'use strict';
// ssh config: reading host aliases and Include lines, `ssh -G` output, and writing a host block.

const ADDED_BY = '(added by Git Accounts Manager)';

/**
 * Concrete host aliases in an ssh config, as [{alias, hostName}]: from Host lines, and from Match blocks that only name
 * hosts. ssh keeps the first HostName it reads for an alias, whichever block it is in. Patterns aren't aliases.
 */
function sshHosts(text) {
  const hosts = new Map();
  let current = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^(\S+?)(?:\s*=\s*|\s+)(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'host' || key === 'match') {
      const names = key === 'host' ? value.split(/\s+/) : matchHosts(value);
      current = names.filter(alias => !/[*?!]/.test(alias));
      for (const alias of current) if (!hosts.has(alias)) hosts.set(alias, null);
    } else if (key === 'hostname') {
      for (const alias of current) if (hosts.get(alias) === null) hosts.set(alias, value);
    }
  }
  return [...hosts].map(([alias, hostName]) => ({ alias, hostName: hostName ?? alias }));
}

/** The hosts a Match line names; none when it has other conditions, which only ssh can tell. */
function matchHosts(value) {
  const words = value.split(/\s+/);
  const names = [];
  while (words.length) {
    const criterion = words.shift().toLowerCase();
    if (criterion === 'final' || criterion === 'canonical') continue;
    const argument = words.shift();
    if (!argument || !(['host', 'originalhost'].includes(criterion) || (criterion === 'user' && argument === 'git'))) return [];
    if (criterion !== 'user') names.push(...argument.split(','));
  }
  return names;
}

/** The file patterns an ssh config's Include lines name, in order (quotes removed). */
function sshIncludes(text) {
  const patterns = [];
  for (const raw of text.split('\n')) {
    const m = raw.replace(/#.*/, '').trim().match(/^include(?:\s*=\s*|\s+)(.+)$/i);
    if (m) patterns.push(...(m[1].match(/"[^"]*"|\S+/g) ?? []).map(p => p.replace(/^"|"$/g, '')));
  }
  return patterns;
}

/** `ssh -G <alias>` output as {hostname, port, identityFiles}. */
function parseSshG(text) {
  const result = { hostname: null, port: '22', identityFiles: [] };
  for (const line of text.split('\n')) {
    const [key, ...rest] = line.trim().split(/\s+/);
    const value = rest.join(' ');
    if (key === 'hostname') result.hostname = value;
    else if (key === 'port') result.port = value;
    else if (key === 'identityfile') result.identityFiles.push(value);
  }
  return result;
}

/** The lines of `ssh -G` output that decide which key, and so which account, a host signs in with. */
function sshKeyLines(text) {
  return text.split('\n').map(line => line.trim())
    .filter(line => /^(hostname|port|identityfile|identitiesonly|identityagent|certificatefile) /i.test(line)).join('\n');
}

/**
 * What to remember about a host after `ssh -T`: {ok, login, stamp}. result is {ok, login}; stamp identifies the key
 * the host uses. Without a login in the answer, the one learnt before stays (a key with a passphrase fails until the
 * ssh-agent has it, and some servers never say who you are), unless the host now uses another key.
 */
function nextProbe(old, result, stamp) {
  const sameKey = !old?.stamp || !stamp || old.stamp === stamp;
  return { ok: result.ok, login: result.login ?? (sameKey ? old?.login ?? null : null), stamp };
}

/** The known_hosts name of a host and port: "host", or "[host]:port" when the port isn't 22. */
function knownHostName(hostname, port = '22') {
  return String(port) === '22' ? hostname : `[${hostname}]:${port}`;
}

/** The SSH host alias the setup gives a login on a server, e.g. github-octocat or gitlab-me. */
function hostAlias(server, login) {
  return `${server.prefix}-${login.toLowerCase()}`;
}

/** The key file name (in ~/.ssh) the setup gives a login on a server, e.g. github_octocat. */
function keyName(server, login) {
  return `${server.prefix}_${login.toLowerCase()}`;
}

/** An ssh config block for a login's own key; port 443 when the server offers it (port 22 is often blocked). */
function hostBlock({ alias, hostName, port, identityFile, comment }) {
  return [
    `# ${comment} ${ADDED_BY}`,
    `Host ${alias}`,
    `  HostName ${hostName}`,
    ...(port && String(port) !== '22' ? [`  Port ${port}`] : []),
    '  User git',
    `  IdentityFile ${identityFile}`,
    '  IdentitiesOnly yes',
  ].join('\n');
}

/** The host block the setup writes for a login on a server. */
function serverHostBlock(server, login, identityFile) {
  return hostBlock({
    alias: hostAlias(server, login),
    hostName: server.port443 ?? server.ssh[0],
    port: server.port443 ? 443 : 22,
    identityFile,
    comment: `${server.name} account ${login}`,
  });
}

/**
 * The ssh config with a block added before its first Host or Match: ssh takes the first value it reads, and a
 * `Host *` earlier in the file would otherwise offer its keys first. Lines before the first Host stay global.
 * Comments right above that Host stay with it.
 */
function insertHostBlock(config, block) {
  const lines = config.split('\n');
  let first = lines.findIndex(line => /^\s*(host|match)\b/i.test(line));
  while (first > 0 && /^\s*#/.test(lines[first - 1])) first--;
  if (first === -1) return `${config}${config && !config.endsWith('\n') ? '\n' : ''}${config ? '\n' : ''}${block}\n`;
  lines.splice(first, 0, ...block.split('\n'), '');
  return lines.join('\n');
}

/** Whether a comment of the setup names an alias's login. Up to 0.1.1, adding a second account split the first one's comment off. */
const hasOwnComment = (lines, alias) => lines.some(line => {
  const login = line.trim().endsWith(ADDED_BY) && / account (\S+) \(/.exec(line)?.[1];
  return login && alias.endsWith(`-${login.toLowerCase()}`);
});

/** Where the block the setup added for an alias is, as {lines, start, end} (its comment line up to its last); null when absent. */
function ownBlock(config, alias) {
  const lines = config.split('\n');
  const host = lines.findIndex(line => line.trim() === `Host ${alias}`);
  if (host === -1) return null;
  let end = host + 1;
  while (end < lines.length && /^\s+\S/.test(lines[end])) end++;
  if (lines[host - 1]?.trim().endsWith(ADDED_BY)) return { lines, start: host - 1, end };
  const asWritten = /^ +HostName \S+( +Port 443)? +User git +IdentityFile \S+ +IdentitiesOnly yes$/.test(lines.slice(host + 1, end).join(' '));
  return asWritten && hasOwnComment(lines, alias) ? { lines, start: host, end } : null;
}

/** The ssh config without the block the setup added for an alias, as {config, block}; null when there is no such block. */
function removeHostBlock(config, alias) {
  const own = ownBlock(config, alias);
  if (!own) return null;
  const { lines, start, end } = own;
  const block = lines.slice(start, end).join('\n');
  const blank = lines[end]?.trim() === '' && end < lines.length - 1 ? 1 : 0; // the blank line that separated it
  lines.splice(start, end - start + blank);
  return { config: lines.join('\n'), block };
}

/** The ssh config with another key file in the block the setup added for an alias; null when it has no such block. */
function replaceKeyFile(config, alias, keyFile) {
  const own = ownBlock(config, alias);
  const at = own?.lines.findIndex((line, i) => i > own.start && i < own.end && /^\s*identityfile\b/i.test(line)) ?? -1;
  if (at === -1) return null;
  own.lines[at] = `  IdentityFile ${keyFile}`;
  return own.lines.join('\n');
}

module.exports = {
  sshHosts, sshIncludes, parseSshG, sshKeyLines, nextProbe, knownHostName, hostAlias, keyName, hostBlock, serverHostBlock,
  insertHostBlock, removeHostBlock, replaceKeyFile,
};
