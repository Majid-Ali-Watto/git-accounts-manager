'use strict';
// The "Git Accounts Manager" output channel. Programs that fail are logged at debug level (Developer: Set Log Level…).

const vscode = require('vscode');
const { t } = require('./core');
const { logFailures } = require('./lib/run');

const log = vscode.window.createOutputChannel('Git Accounts Manager', { log: true });
logFailures(text => log.debug(text));

/** Run a command's action; an error is logged and shown with a button to the log, instead of VS Code's bare message. */
async function reportErrors(action) {
  try {
    return await action();
  } catch (error) {
    log.error(error);
    vscode.window.showErrorMessage(`Git Accounts Manager: ${error.message}`, t('Show log')).then(show => show && log.show());
  }
}

module.exports = { log, reportErrors };
