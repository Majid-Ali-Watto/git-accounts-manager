'use strict';
// Installing the commit and push guard in a repo's own hooks folder, next to any hooks that are there.

const fs = require('fs');
const path = require('path');
const { GUARD, addHookLine, removeHookLine, hasHookLine } = require('../core/guard');
const { t } = require('../core/l10n');
const { run, firstLine } = require('./run');

const readText = file => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

/** {common (the .git folder), hooks (where git looks for hooks), shared: hooks is elsewhere (core.hooksPath: husky, or global)}. */
async function hookDirs(root) {
  const r = await run('git', ['rev-parse', '--git-common-dir', '--git-path', 'hooks'], root);
  if (!r.ok) throw new Error(`git rev-parse: ${firstLine(r.err)}`);
  const [common, hooks] = r.out.trim().split('\n').map(dir => path.resolve(root, dir));
  return { common, hooks, shared: hooks !== path.join(common, 'hooks') };
}

/** Whether git runs the guard in a repo: its script is there and every hook calls it. */
async function isInstalled(root) {
  const { common, hooks } = await hookDirs(root);
  if (!fs.existsSync(path.join(common, GUARD.SECTION, 'guard'))) return false;
  const dirs = path.basename(hooks) === '_' ? [path.dirname(hooks)] : [hooks]; // husky keeps the user's hooks one folder up
  return GUARD.HOOKS.every(hook => dirs.some(dir => hasHookLine(readText(path.join(dir, hook)) ?? '')));
}

/** Write the guard's script, and add its line to the repo's hooks unless they are shared. Returns {shared, hooks}. */
async function install(root) {
  const { common, hooks, shared } = await hookDirs(root);
  const files = shared ? [] : GUARD.HOOKS.map(hook => {
    const file = path.join(hooks, hook);
    // a link usually leads to a script in the repo, which would then be changed for everyone
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(t('{0} is a symbolic link: add the guard to it yourself', file));
    const text = addHookLine(readText(file), hook);
    if (text === null) throw new Error(t('{0} isn\'t a shell script: add the guard to it yourself', file));
    return [file, text];
  });
  fs.mkdirSync(path.join(common, GUARD.SECTION), { recursive: true });
  writeProgram(path.join(common, GUARD.SECTION, 'guard'), GUARD.SCRIPT);
  if (!shared) fs.mkdirSync(hooks, { recursive: true });
  for (const [file, text] of files) writeProgram(file, text);
  return { shared, hooks };
}

/** Take the guard out again; hooks with other lines keep those. */
async function uninstall(root) {
  const { common, hooks, shared } = await hookDirs(root);
  for (const hook of shared ? [] : GUARD.HOOKS) {
    const file = path.join(hooks, hook);
    const text = readText(file);
    if (text === null || !hasHookLine(text)) continue;
    const rest = removeHookLine(text);
    if (rest === null) fs.rmSync(file);
    else fs.writeFileSync(file, rest);
  }
  fs.rmSync(path.join(common, GUARD.SECTION), { recursive: true, force: true });
}

function writeProgram(file, text) {
  fs.writeFileSync(file, text, { mode: 0o755 });
  fs.chmodSync(file, fs.statSync(file).mode | 0o111); // mode counts only for new files
}

module.exports = { isInstalled, install, uninstall };
