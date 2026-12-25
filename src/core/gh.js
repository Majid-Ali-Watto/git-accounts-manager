'use strict';
// Reading the output of `gh auth status`, and which servers gh works with.

/**
 * Accounts `gh auth status` lists, on github.com and GitHub Enterprise servers, as [{host, login, active, ok, scopes}]. timedOut is set when GitHub didn't
 * answer: the account is still signed in, so it counts as ok.
 */
function ghAccounts(text) {
  const accounts = [];
  let host = null;
  for (const line of text.split('\n')) {
    const heading = line.match(/^(\S+)\s*$/);
    if (heading) {
      host = heading[1];
      continue;
    }
    const login = line.match(/(Logged in to|Failed to log in to|Timeout trying to log in to) (\S+) account (\S+)/);
    if (login) {
      accounts.push({ host: login[2] || host, login: login[3], active: false, ok: !login[1].startsWith('Failed'), scopes: [],
        ...(login[1].startsWith('Timeout') && { timedOut: true }) });
    } else if (accounts.length && /Active account: true/.test(line)) {
      accounts[accounts.length - 1].active = true;
    } else if (accounts.length && /Token scopes:/.test(line)) {
      accounts[accounts.length - 1].scopes = [...line.matchAll(/'([^']+)'/g)].map(m => m[1]);
    }
  }
  return accounts;
}

/** Whether gh works with a server: github.com and GitHub Enterprise. */
const isGitHub = server => server?.kind === 'github';

/** The environment variables that make gh ignore its own accounts for a host, in gh's order. */
const ghTokenVariables = host => (/^(github\.com|github\.localhost|(.+\.)?ghe\.com)$/i.test(host)
  ? ['GH_TOKEN', 'GITHUB_TOKEN'] : ['GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN']);

module.exports = { ghAccounts, isGitHub, ghTokenVariables };
