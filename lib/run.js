'use strict';
const { execFile } = require('child_process');

/** Run a program without a shell; never rejects. env adds to VS Code's environment. */
function run(cmd, args, cwd, { timeout = 15_000, env } = {}) {
  return new Promise(resolve => {
    const options = { cwd, timeout, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env } };
    execFile(cmd, args, options, (error, stdout, stderr) =>
      resolve({ ok: !error, out: String(stdout), err: String(stderr), missing: error?.code === 'ENOENT' }));
  });
}

function firstLine(text) {
  return text.trim().split('\n').pop() || 'no answer';
}

module.exports = { run, firstLine };
