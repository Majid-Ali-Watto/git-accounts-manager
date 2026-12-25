'use strict';
// Running interactive programs (gh auth login, ssh-keygen, ssh-add, git clone) in a VS Code terminal, so passwords
// and passphrases are typed there and never pass through the extension.

const vscode = require('vscode');

/**
 * Run an interactive program in a terminal and wait until done(terminal) says it did its job (then close it), or
 * it exits or is closed without that (the terminal stays open to show why). done is polled, since the terminal
 * tells nothing else. Resolves true or false.
 */
function inTerminal(name, cmd, args, done, { env, timeoutMs = 15 * 60_000 } = {}) {
  return new Promise(resolve => {
    const terminal = vscode.window.createTerminal({ name, shellPath: cmd, shellArgs: args, env });
    terminal.show();
    const started = Date.now();
    let finished = false;
    let busy = false;
    const finish = ok => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      closed.dispose();
      if (ok) terminal.dispose();
      resolve(ok);
    };
    const closed = vscode.window.onDidCloseTerminal(t => t === terminal && done(terminal).then(finish, () => finish(false)));
    const timer = setInterval(async () => {
      if (busy || finished) return;
      busy = true;
      try {
        if (await done(terminal)) finish(true);
        else if (terminal.exitStatus || Date.now() - started > timeoutMs) finish(false);
      } catch {
        finish(false);
      } finally {
        busy = false;
      }
    }, 2000);
  });
}

module.exports = { inTerminal };
