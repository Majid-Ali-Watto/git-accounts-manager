'use strict';
const fs = require('fs');
const path = require('path');

const SKIP = new Set(['node_modules', 'vendor', 'bower_components', 'venv', '__pycache__', 'target', 'dist', 'build']);

/**
 * The git repos in some folders and below them (nested ones too), in order. Links, hidden folders and ones that only
 * hold dependencies or build output are skipped, and it stops at depth levels, or once it has seen maxDirs folders.
 */
async function findRepos(folders, { depth = 4, maxDirs = 5000 } = {}) {
  const found = new Set();
  let level = [...folders];
  let seen = 0;
  for (let i = 0; i <= depth && level.length && seen < maxDirs; i++) {
    const dirs = level.slice(0, maxDirs - seen);
    seen += dirs.length;
    const lists = await Promise.all(dirs.map(dir => fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])));
    level = lists.flatMap((entries, n) => {
      if (entries.some(e => e.name === '.git')) found.add(dirs[n]); // a folder, or a file in worktrees and submodules
      return entries.filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)).map(e => path.join(dirs[n], e.name));
    });
  }
  return [...found].sort();
}

module.exports = { findRepos };
