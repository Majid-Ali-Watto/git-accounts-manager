'use strict';
// Commits that aren't pushed yet and were made with another account's email, and rewriting them.

const { same } = require('./common');

const LOG_FORMAT = '%H%x00%an%x00%ae%x00%s%x1e';

/** `git log --format=LOG_FORMAT` output as [{sha, name, email, subject}], newest first. */
function parseLog(text) {
  return text.split('\x1e').map(entry => entry.trim()).filter(Boolean)
    .map(entry => entry.split('\0')).map(([sha, name, email, subject = '']) => ({ sha, name, email, subject }));
}

/**
 * The commits the user made with an email the account doesn't use: ones by an email saved for another account or set
 * in git config (emails), or under the account's own name. Commits by other people don't count.
 */
function wrongCommits(commits, identity, { identities = {}, emails = [] } = {}) {
  if (!identity?.email) return [];
  const mine = [...Object.values(identities).map(i => i?.email), ...emails];
  return commits.filter(c => !same(c.email, identity.email) && (mine.some(email => same(email, c.email)) || c.name === identity.name));
}

const utf8 = text => Buffer.from(text, 'utf8').toString('latin1');

/**
 * A raw commit object (as latin1 text, so every byte survives) with its parents replaced through a Map and, when an
 * identity is given, made by it. Signatures are dropped, since they no longer match; the rest stays byte for byte.
 */
function rewriteCommit(raw, parents, identity) {
  const end = raw.indexOf('\n\n');
  const headers = raw.slice(0, end).split(/\n(?! )/) // a header's further lines start with a space
    .filter(line => !/^gpgsig(-sha256)? /.test(line))
    .map(line => {
      const [key] = line.split(' ', 1);
      if (key === 'parent') return `parent ${parents.get(line.slice(7)) ?? line.slice(7)}`;
      if (!identity || (key !== 'author' && key !== 'committer')) return line;
      const m = /^\w+ (.*?) ?<([^>]*)> (.*)$/.exec(line);
      return m ? `${key} ${identity.name ? utf8(identity.name) : m[1]} <${identity.email ? utf8(identity.email) : m[2]}> ${m[3]}` : line;
    });
  return headers.join('\n') + raw.slice(end);
}

module.exports = { LOG_FORMAT, parseLog, wrongCommits, rewriteCommit };
