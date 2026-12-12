'use strict';
// ssh config: reading host aliases and Include lines, `ssh -G` output, and writing a host block.

/** Concrete Host aliases in an ssh config, as [{alias, hostName}]. Match blocks are skipped; patterns aren't aliases. */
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
  return hosts.map(h => ({ alias: h.alias, hostName: h.hostName ?? h.alias }));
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
    `# ${comment} (added by Git Accounts Manager)`,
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
 */
function insertHostBlock(config, block) {
  const lines = config.split('\n');
  const first = lines.findIndex(line => /^\s*(host|match)\b/i.test(line));
  if (first === -1) return `${config}${config && !config.endsWith('\n') ? '\n' : ''}${config ? '\n' : ''}${block}\n`;
  lines.splice(first, 0, ...block.split('\n'), '');
  return lines.join('\n');
}

module.exports = {
  sshHosts, sshIncludes, parseSshG, knownHostName, hostAlias, keyName, hostBlock, serverHostBlock, insertHostBlock,
};
