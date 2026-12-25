'use strict';
// Reading `git config --list -z`, and which HTTPS credentials it makes git use for a URL.

/** `git config --list -z` output as [[key, value]], lowest precedence first (system, global, then the repo's own). */
function parseConfig(text) {
  return text.split('\0').filter(Boolean).map(entry => {
    const end = entry.indexOf('\n');
    return end === -1 ? [entry, 'true'] : [entry.slice(0, end), entry.slice(end + 1)]; // a key without a value is true
  });
}

/** Every value of a key (its section and name in lower case, as git lists them). */
const configAll = (config, key) => config.filter(([k]) => k === key).map(([, value]) => value);

/** The value git uses for a key, or undefined. */
const configValue = (config, key) => configAll(config, key).pop();

/** Whether a `credential.<pattern>.…` section applies to a URL: same scheme and host, and the pattern's path if any. */
function credentialMatches(pattern, url) {
  try {
    const p = new URL(pattern);
    const u = new URL(url);
    return p.protocol === u.protocol && p.host === u.host && (!p.username || p.username === u.username)
      && (p.pathname === '/' || u.pathname === p.pathname || u.pathname.startsWith(p.pathname.replace(/\/?$/, '/')));
  } catch {
    return false;
  }
}

/**
 * Where git gets the credentials for an HTTPS URL: {helpers (names, in the order git asks), gh (whether gh is asked
 * first, so its active account answers), username (credential.username, or null)}.
 */
function httpsCredential(config, url) {
  let helpers = [];
  let username = null;
  for (const [key, value] of config) {
    const m = /^credential\.(?:(.*)\.)?(helper|username)$/s.exec(key);
    if (!m || (m[1] !== undefined && !credentialMatches(m[1], url))) continue;
    if (m[2] === 'username') username = value;
    else helpers = value ? [...helpers, value] : []; // an empty helper clears the ones before it
  }
  const names = helpers.map(h => (/\bgh(\.exe)?["']?\s+auth git-credential/.test(h) ? 'gh' : helperName(h)));
  return { helpers: names, gh: names[0] === 'gh', username };
}

/** A helper's short name: "osxkeychain", or the program's file name for a path or a shell command. */
function helperName(helper) {
  const program = /^!?\s*(?:"([^"]+)"|'([^']+)'|((?:\\.|\S)+))/.exec(helper);
  return (program?.[1] ?? program?.[2] ?? program?.[3] ?? helper).split(/[\\/]/).pop().replace(/^git-credential-|\.exe$/g, '');
}

module.exports = { parseConfig, configAll, configValue, httpsCredential };
