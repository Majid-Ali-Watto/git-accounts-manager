'use strict';
// Reading and writing a repo's .git-account file. The repo may be someone else's, so a link there is never written through.

const fs = require('fs');
const path = require('path');
const { t } = require('../core/l10n');
const { PROJECT_FILE } = require('../core/project');

const { O_WRONLY, O_CREAT, O_TRUNC, O_NOFOLLOW = 0 } = fs.constants; // Windows has no O_NOFOLLOW

/** The file's text, or null when there is none. */
function readProjectFile(root) {
  try {
    return fs.readFileSync(path.join(root, PROJECT_FILE), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Write the file; throws when it is a symbolic link, which could point at any file on the computer. */
function writeProjectFile(root, text) {
  const file = path.join(root, PROJECT_FILE);
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(t('{0} is a symbolic link, so it wasn\'t written. Delete the link and try again.', PROJECT_FILE));
  }
  const fd = fs.openSync(file, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, 0o644);
  try {
    fs.writeFileSync(fd, text);
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { readProjectFile, writeProjectFile };
