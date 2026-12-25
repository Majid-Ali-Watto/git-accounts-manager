'use strict';
// Signing commits with the key of the account they are made as.

const { same, hasControl } = require('./common');
const { t } = require('./l10n');
const { parseAccountKey, sameAccount } = require('./providers');

/** Whether text can be an identity's signingKey: the path of an SSH .pub file, or a GPG key id. */
function isSigningKey(text) {
  return typeof text === 'string' && !hasControl(text) && !text.startsWith('-') && text.length < 500
    && (/\.pub$/.test(text) || /^(0x)?[0-9A-F]{8,40}!?$/i.test(text));
}

const formatOf = key => (/\.pub$/.test(key) ? 'ssh' : 'openpgp');
const sameKey = (a, b) => same(a.replace(/\\/g, '/'), b.replace(/\\/g, '/'));

/** The login of another saved account that signs with a key, or undefined. */
function ownerOfKey(identities, key, account) {
  const owner = Object.entries(identities ?? {}).find(([k, i]) => i?.signingKey && key && sameKey(i.signingKey, key)
    && !sameAccount(parseAccountKey(k), account));
  return owner && parseAccountKey(owner[0]).login;
}

/**
 * What is wrong with how a repo signs, compared with an account, as {problem, config}; null when nothing is. signing
 * is {key, format, sign} from the repo's config; config is what to write to the repo to fix it, as [[key, value]].
 */
function judgeSigning(signing, account, identity, identities) {
  if (!signing || !account) return null;
  const key = identity?.signingKey;
  if (key) {
    if (signing.sign && signing.key && sameKey(signing.key, key) && signing.format === formatOf(key)) return null;
    return {
      problem: signing.sign ? t('Commits are signed with {0}, {1} signs with {2}', signing.key || t('the default key'), account.login, key)
        : t('Commits aren\'t signed, {0} signs with {1}', account.login, key),
      config: signingConfig(key),
    };
  }
  const owner = signing.sign && ownerOfKey(identities, signing.key, account);
  return owner ? { problem: t('Commits are signed with the key of {0}', owner), config: [['commit.gpgsign', 'false']] } : null;
}

/** `gpg --list-secret-keys --with-colons` output as [{id (the fingerprint), user}]. */
function parseGpgKeys(text) {
  const keys = [];
  for (const line of text.split('\n')) {
    const fields = line.split(':');
    if (fields[0] === 'sec') keys.push({ id: '', user: '' });
    const key = keys[keys.length - 1];
    if (key && fields[0] === 'fpr' && !key.id) key.id = fields[9];
    if (key && fields[0] === 'uid' && !key.user) key.user = fields[9].replace(/\\x3a/g, ':');
  }
  return keys.filter(key => key.id);
}

/** What to write to git config to sign with a key, as [[key, value]]. */
const signingConfig = key => [['user.signingkey', key], ['gpg.format', formatOf(key)], ['commit.gpgsign', 'true']];

module.exports = { parseGpgKeys, signingConfig, isSigningKey, judgeSigning };
