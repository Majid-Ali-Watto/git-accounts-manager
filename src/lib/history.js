'use strict';
// Rewriting commits that aren't pushed yet, as git objects: the working tree and the index are never touched.

const fs = require('fs');
const path = require('path');
const { rewriteCommit } = require('../core/commits');
const { t } = require('../core/l10n');
const { run, firstLine } = require('./run');

const MOST = 1000;
const NOT_PUSHED = ['HEAD', '--not', '--remotes'];
const BUSY = ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG'];

/** git's output, or an Error with its last line. */
async function git(root, args, options) {
  const r = await run('git', args, root, options);
  if (!r.ok) throw new Error(`git ${args[0]}: ${firstLine(r.err)}`);
  return r.out;
}

/**
 * Give commits that aren't pushed another author and committer, and rebuild the ones after them on top. Moves the
 * current branch from its old commit to the new one in one step. Returns {from, to, rewritten}; throws when it can't.
 */
async function changeIdentity(root, shas, identity) {
  const gitDir = path.resolve(root, (await git(root, ['rev-parse', '--git-dir'])).trim());
  if (BUSY.some(file => fs.existsSync(path.join(gitDir, file)))) {
    throw new Error(t('A rebase, merge or similar is in progress in this repo: finish it first'));
  }
  const from = (await git(root, ['rev-parse', 'HEAD'])).trim();
  const list = (await git(root, ['rev-list', '--topo-order', '--reverse', `--max-count=${MOST + 1}`, ...NOT_PUSHED])).split('\n').filter(Boolean);
  if (list.length > MOST) throw new Error(t('More than {0} commits aren\'t pushed: rewrite them with git itself', MOST));
  const change = new Set(shas);
  if ([...change].some(sha => !list.includes(sha))) throw new Error(t('Some of these commits are pushed, or no longer on this branch'));

  const objects = await readCommits(root, list);
  const moved = new Map(); // old sha -> new sha
  for (const sha of list) {
    const raw = objects.get(sha);
    const parents = [...raw.slice(0, raw.indexOf('\n\n')).matchAll(/^parent (\w+)$/gm)].map(m => m[1]);
    if (!change.has(sha) && !parents.some(p => moved.has(p))) continue;
    const next = rewriteCommit(raw, moved, change.has(sha) ? identity : null);
    const input = { input: next, encoding: 'latin1' };
    moved.set(sha, (await git(root, ['hash-object', '-t', 'commit', '-w', '--stdin'], input)).trim());
  }
  const to = moved.get(from) ?? from;
  await moveHead(root, to, from);
  return { from, to, rewritten: moved.size };
}

/** Move the current branch to a commit, only if it is still at the one expected. */
async function moveHead(root, to, expected) {
  await git(root, ['update-ref', '-m', 'git-accounts-manager: change commit identity', 'HEAD', to, expected]);
}

/** Raw commit objects by sha, as latin1 text so no byte changes. */
async function readCommits(root, shas) {
  const out = await git(root, ['cat-file', '--batch'], { input: `${shas.join('\n')}\n`, encoding: 'latin1', timeout: 60_000 });
  const objects = new Map();
  let at = 0;
  while (at < out.length) {
    const end = out.indexOf('\n', at);
    const [sha, type, size] = out.slice(at, end).split(' ');
    if (type !== 'commit') throw new Error(`git cat-file: ${sha} ${type}`);
    objects.set(sha, out.slice(end + 1, end + 1 + Number(size)));
    at = end + 1 + Number(size) + 1;
  }
  return objects;
}

module.exports = { NOT_PUSHED, changeIdentity, moveHead };
