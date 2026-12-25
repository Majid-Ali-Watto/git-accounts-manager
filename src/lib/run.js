'use strict';
const { execFile } = require('child_process');
const { hideCredentials } = require('../core/remote');

let onFailure = () => {};

/** Call log(text) for every program that fails, with its name and last error line; arguments may be private, so not those. */
function logFailures(log) {
  onFailure = log;
}

/**
 * Run a program without a shell; never rejects. env adds to VS Code's environment, input goes to its stdin, and
 * encoding (utf8 by default) is for both ways.
 */
function run(cmd, args, cwd, { timeout = 15_000, env, input, encoding = 'utf8' } = {}) {
  return new Promise(resolve => {
    const options = { cwd, timeout, encoding, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env } };
    const child = execFile(cmd, args, options, (error, stdout, stderr) => {
      const err = String(stderr);
      if (error) onFailure(`${cmd} ${args[0]}: ${error.killed ? 'timed out' : error.code} ${hideCredentials(firstLine(err))}`);
      resolve({ ok: !error, out: String(stdout), err, missing: error?.code === 'ENOENT', timedOut: Boolean(error?.killed) });
    });
    if (input === undefined) return;
    child.stdin.on('error', () => {}); // it may exit without reading; its result says why
    child.stdin.end(input, encoding);
  });
}

function firstLine(text) {
  return text.trim().split('\n').pop() || 'no answer';
}

module.exports = { run, firstLine, logFailures };
