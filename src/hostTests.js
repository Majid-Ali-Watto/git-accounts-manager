'use strict';
// Testing SSH hosts with `ssh -T`, and noticing when a tested host may sign in as someone else.

const core = require('./core');
const ssh = require('./lib/ssh');
const { log } = require('./log');

/** The hosts worth testing: aliases in the ssh config, github.com, and any host tested before. */
function testTargets(accounts) {
  const { probes } = accounts;
  return Object.values(accounts.loadEndpoints())
    .filter(e => e.explicit || e.alias === 'github.com' || probes[e.alias.toLowerCase()])
    .map(e => e.alias);
}

/** Ask each host which account its key signs in as, and remember it (core.nextProbe says what is kept). */
async function testHosts(accounts, aliases = testTargets(accounts)) {
  const endpoints = accounts.loadEndpoints();
  const keys = aliases.map(a => a.toLowerCase());
  keys.forEach(k => accounts.testing.add(k));
  try {
    const results = await Promise.all(aliases.map(async alias => {
      const endpoint = endpoints[alias.toLowerCase()];
      if (!endpoint) return { alias, ok: false, login: null, error: core.t('not a git host this extension knows') };
      const stamp = await ssh.keyStamp(alias);
      const probe = await ssh.probe(alias, endpoint.server);
      if (!probe.ok) log.warn(`SSH host ${alias}: ${probe.error}`);
      return { alias, server: endpoint.server, stamp, ...probe };
    }));
    const next = { ...accounts.probes };
    for (const r of results) next[r.alias.toLowerCase()] = core.nextProbe(next[r.alias.toLowerCase()], r, r.stamp);
    await accounts.setProbes(next);
    accounts.loadEndpoints();
    return results.map(r => {
      const { login } = next[r.alias.toLowerCase()];
      return { ...r, greeted: r.login, login, before: !r.ok && login };
    });
  } finally {
    keys.forEach(k => accounts.testing.delete(k));
  }
}

/** The tested hosts whose key or settings changed since their test, and the open repo's host when it was never tested. */
async function changedHosts(accounts) {
  const { remote } = accounts.state ?? {};
  const host = remote?.protocol === 'ssh' ? remote.host.toLowerCase() : null;
  const keys = new Set([...(accounts.checkHosts ? Object.keys(accounts.probes) : []), host].filter(k => accounts.endpoints[k]));
  accounts.checkHosts = false;
  const stamps = await Promise.all([...keys].map(async k => [k, await ssh.keyStamp(accounts.endpoints[k].alias)]));
  const { probes } = accounts;
  return stamps.filter(([k, stamp]) => !probes[k] || (stamp && stamp !== probes[k].stamp)).map(([k]) => k);
}

/** Test hosts in the background when that can tell something new: all on the first run, then only changedHosts(). */
async function testChanged(accounts) {
  const firstRun = Object.keys(accounts.probes).length === 0;
  const due = firstRun ? testTargets(accounts) : await changedHosts(accounts);
  const aliases = due.map(a => a.toLowerCase()).filter(k => !accounts.testing.has(k) && accounts.endpoints[k])
    .map(k => accounts.endpoints[k].alias);
  if (!aliases.length) return;
  await testHosts(accounts, aliases);
  await accounts.refresh();
}

module.exports = { testHosts, testChanged };
