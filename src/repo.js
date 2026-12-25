'use strict';
// Reading a repo: its remotes, commit identity, commits that aren't pushed, guard, and project account (its
// .git-account file or a folder rule). Also which repo is the open one.

const vscode = require('vscode');
const os = require('os');
const path = require('path');
const core = require('./core');
const { run } = require('./lib/run');
const { NOT_PUSHED } = require('./lib/history');
const { isInstalled } = require('./lib/hooks');
const { readProjectFile } = require('./lib/projectFile');

/** The folder of the active editor's file, when that file is on disk and in the workspace; otherwise null. */
function activeDir() {
  const uri = vscode.window.activeTextEditor?.document.uri;
  return uri?.scheme === 'file' && vscode.workspace.getWorkspaceFolder(uri) ? path.dirname(uri.fsPath) : null;
}

/**
 * The root of the repo to show, or null: the active file's own repo (which may be nested in the workspace folder),
 * the last one shown while no file is active, or the workspace folder's.
 */
async function findRoot(lastRoot) {
  const uri = vscode.window.activeTextEditor?.document.uri;
  const folderOf = u => vscode.workspace.getWorkspaceFolder(u);
  const dir = activeDir();
  const last = !dir && lastRoot && folderOf(vscode.Uri.file(lastRoot)) ? lastRoot : null;
  const folder = (uri && folderOf(uri)) ?? vscode.workspace.workspaceFolders?.[0];
  for (const cwd of [dir, last, folder?.uri.scheme === 'file' ? folder.uri.fsPath : null]) {
    const top = cwd ? await run('git', ['rev-parse', '--show-toplevel'], cwd) : { ok: false };
    if (top.ok && top.out.trim()) return core.diskPath(path.resolve(top.out.trim())); // git writes / on Windows too
  }
  return null;
}

/**
 * A repo as {root, remoteName, remote, pushUrls, otherRemotes, config, email, name, signing, commits, guard, project}.
 * remoteName is the remote a plain `git push` uses on the current branch, remote the URL it pushes to, and pushUrls
 * the ones set apart from its fetch URL, usually none. guard is undefined when off, else whether its hooks are there.
 * folderRules: the folderAccounts setting.
 */
async function readRepo(folderRules, root) {
  const [remoteList, configList, branch, log] = await Promise.all([
    run('git', ['remote', '-v'], root),
    run('git', ['config', '--list', '-z'], root),
    run('git', ['symbolic-ref', '--short', '-q', 'HEAD'], root),
    run('git', ['log', '-n', '200', `--format=${core.LOG_FORMAT}`, ...NOT_PUSHED], root),
  ]);
  const config = core.parseConfig(configList.out);
  const value = key => core.configValue(config, key);
  const remotes = core.parseRemotes(remoteList.out);
  const remoteName = core.pushRemoteName(remotes.map(r => r.name), config, branch.out.trim());
  const isOn = text => /^(true|yes|on|1)$/i.test(text ?? '');
  return {
    root,
    remoteName,
    remote: remotes.find(r => r.name === remoteName)?.pushUrls[0] ?? '',
    pushUrls: core.configAll(config, `remote.${remoteName}.pushurl`),
    otherRemotes: remotes.filter(r => r.name !== remoteName)
      .map(r => ({ name: r.name, url: r.pushUrls[0] ?? r.fetch, pushUrls: core.configAll(config, `remote.${r.name}.pushurl`) })),
    config,
    email: value('user.email') ?? '',
    name: value('user.name') ?? '',
    signing: { key: tilde(value('user.signingkey') ?? ''), format: value('gpg.format') ?? 'openpgp', sign: isOn(value('commit.gpgsign')) },
    commits: core.parseLog(log.out),
    guard: value(`${core.GUARD.SECTION}.guard`) ? await isInstalled(root).catch(() => false) : undefined,
    project: readProject(root) ?? core.folderProject(folderRules, root, os.homedir()),
  };
}

/** A path with the home folder as ~, the way identities keep key files. */
const tilde = file => (core.diskPath(file).startsWith(core.diskPath(os.homedir()) + path.sep) ? `~${file.slice(os.homedir().length)}` : core.diskPath(file));

/** The repo's .git-account file: parsed with {file}, {error, file} when broken, or null. */
function readProject(root) {
  const file = path.join(root, core.PROJECT_FILE);
  let text;
  try {
    text = readProjectFile(root);
  } catch (error) {
    return { error: `${core.PROJECT_FILE}: ${error.message}`, file };
  }
  if (text === null) return null;
  try {
    return { ...core.parseProject(text, core.PROJECT_FILE), file };
  } catch (error) {
    return { error: error.message, file };
  }
}

module.exports = { activeDir, findRoot, readRepo, tilde };
