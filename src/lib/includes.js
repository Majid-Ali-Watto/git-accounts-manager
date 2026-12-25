'use strict';
// Folder rules for git itself: an includeIf line per rule in the user's global git config, each naming a file here with
// the account's name, email and signing key. The only place that writes global git config, and only after the user agreed.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DATA_DIR } = require('../constants');
const { run, firstLine } = require('./run');

const DIR = path.join(DATA_DIR, 'folders');
const GITDIR = process.platform === 'win32' ? 'gitdir/i' : 'gitdir';

const keyOf = folder => `includeIf.${GITDIR}:${folder.replace(/\\/g, '/').replace(/\/*$/, '/')}.path`;
const fileOf = folder => path.join(DIR, `${crypto.createHash('sha256').update(folder).digest('hex').slice(0, 12)}.gitconfig`);

async function git(args) {
  const r = await run('git', ['config', ...args]);
  if (!r.ok) throw new Error(`git config: ${firstLine(r.err)}`);
}

/** The global config's lines this extension added, as [[key, file]]. */
async function current() {
  const r = await run('git', ['config', '--global', '-z', '--get-regexp', '^includeif\\.']);
  return r.out.split('\0').filter(Boolean).map(entry => [entry.slice(0, entry.indexOf('\n')), entry.slice(entry.indexOf('\n') + 1)])
    .filter(([, file]) => path.dirname(path.normalize(file)) === DIR);
}

/** The lines for some folders, shortest first: git lets the last one win, so the longest matching folder decides. */
const linesFor = folders => [...folders].sort((a, b) => fullLength(a) - fullLength(b)).map(folder => [keyOf(folder), fileOf(folder)]);
const fullLength = folder => folder.replace(/^~(?=$|[\\/])/, os.homedir()).length;

/**
 * Make the global config and the files match the rules, as [{folder, values: [[key, value]]}]; [] removes them all.
 * Only lines that name this extension's files are ever changed.
 */
async function sync(rules) {
  const wanted = linesFor(rules.map(r => r.folder));
  if (rules.length) fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  for (const { folder, values } of rules) {
    fs.rmSync(fileOf(folder), { force: true });
    for (const [key, value] of values) await git(['--file', fileOf(folder), key, value]);
  }
  const now = await current();
  const same = now.length === wanted.length && now.every(([key, file], i) => key.toLowerCase() === wanted[i][0].toLowerCase() && file === wanted[i][1]);
  if (!same) {
    for (const key of new Set(now.map(([k]) => k))) await git(['--global', '--unset-all', '--fixed-value', key, now.find(([k]) => k === key)[1]]);
    for (const [key, file] of wanted) await git(['--global', '--add', key, file]);
  }
  for (const [, file] of now) if (!wanted.some(([, f]) => f === file)) fs.rmSync(file, { force: true });
}

module.exports = { sync, linesFor };
