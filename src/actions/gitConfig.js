'use strict';
const vscode = require('vscode');
const core = require('../core');
const { run, firstLine } = require('../lib/run');

/** Write [[key, value]] to a repo's own git config (never the global one); false, after saying why, when git refused. */
async function writeConfig(root, entries) {
  for (const [key, value] of entries) {
    const r = await run('git', ['config', '--local', '--replace-all', key, value], root);
    if (r.ok) continue;
    vscode.window.showErrorMessage(`git config ${key}: ${core.hideCredentials(firstLine(r.err))}`);
    return false;
  }
  return true;
}

module.exports = { writeConfig };
