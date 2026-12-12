'use strict';
// The gh commands the extension runs, all against github.com. Results are run()'s {ok, out, err, missing}.

const { run } = require('./run');
const { GH_HOST } = require('../constants');

/** `gh auth status`: every signed-in account, its scopes and which one is active. */
function status() {
  return run('gh', ['auth', 'status', '--hostname', GH_HOST]);
}

/** Make a signed-in account gh's active one. */
function switchTo(login) {
  return run('gh', ['auth', 'switch', '--hostname', GH_HOST, '--user', login]);
}

/** A login's token, or '' when gh has none. Only ever handed back to gh through withToken. */
async function token(login) {
  return (await run('gh', ['auth', 'token', '--hostname', GH_HOST, '--user', login])).out.trim();
}

/** Run gh as its active account. */
function ghRun(args) {
  return run('gh', args);
}

/** Run gh as the token's login, without switching the active account. */
function withToken(ghToken, args) {
  return run('gh', args, undefined, { env: { GH_TOKEN: ghToken } });
}

module.exports = { status, switchTo, token, withToken, run: ghRun };
