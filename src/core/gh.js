'use strict';
// Reading the output of `gh auth status`.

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

module.exports = { ghAccounts };
