'use strict';
// The open repo: its root, origin, commit identity, and project account (its .git-account file or a folder rule).

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('./core');
const { run } = require('./lib/run');

/** The workspace folder of the active editor, or the first one; only folders on disk. */
function activeFolder() {
  const uri = vscode.window.activeTextEditor?.document.uri;
  const folder = (uri && vscode.workspace.getWorkspaceFolder(uri)) ?? vscode.workspace.workspaceFolders?.[0];
  return folder?.uri.scheme === 'file' ? folder.uri.fsPath : null;
}

/** The open repo as {root, remote, email, name, project}, or null outside a git repo. folderRules: folderAccounts. */
async function readRepo(folderRules) {
  const folder = activeFolder();
  const top = folder ? await run('git', ['rev-parse', '--show-toplevel'], folder) : { ok: false };
  if (!top.ok) return null;
  const root = top.out.trim();
  const [remote, email, name] = await Promise.all([
    run('git', ['remote', 'get-url', 'origin'], root),
    run('git', ['config', 'user.email'], root),
    run('git', ['config', 'user.name'], root),
  ]);
  return {
    root,
    remote: remote.ok ? remote.out.trim() : '',
    email: email.out.trim(),
    name: name.out.trim(),
    project: readProject(root) ?? core.folderProject(folderRules, root, os.homedir()),
  };
}

/** The repo's project file (.git-account, or an older name): parsed with {file}, {error, file} when broken, or null. */
function readProject(root) {
  for (const name of [core.PROJECT_FILE, ...core.LEGACY_PROJECT_FILES]) {
    const file = path.join(root, name);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      return { error: `${name}: ${error.message}`, file };
    }
    try {
      return { ...core.parseProject(text, name), file };
    } catch (error) {
      return { error: error.message, file };
    }
  }
  return null;
}

module.exports = { readRepo };
