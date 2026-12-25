'use strict';
// Keeping what the commit and push guard expects (in the repo's own git config) in step with the project's account.

const core = require('./core');
const { run } = require('./lib/run');

const PREFIX = `${core.GUARD.SECTION}.`;

let last = Promise.resolve();

/** Write the guard's values for the open repo when they changed; does nothing where the guard is off. One at a time. */
function syncGuard(accounts) {
  const now = last.then(() => sync(accounts));
  last = now.catch(() => {});
  return now;
}

async function sync(accounts) {
  const { repo, state } = accounts;
  if (repo?.guard === undefined || !accounts.gh.loaded) return;
  const want = repo.project?.account ? state.want : null;
  const wanted = !want ? [] : core.guardValues({
    want, identity: accounts.identityFor(want), server: accounts.serverOf(want), endpoints: accounts.endpoints, usesGh: state.https?.gh,
  }).map(([name, value]) => [PREFIX + name, value]);
  const now = repo.config.filter(([key]) => key.startsWith(PREFIX) && key !== `${PREFIX}guard`);
  if (JSON.stringify(now) === JSON.stringify(wanted)) return;
  for (const key of new Set(now.map(([k]) => k))) await run('git', ['config', '--local', '--unset-all', key], repo.root);
  for (const [key, value] of wanted) await run('git', ['config', '--local', '--add', key, value], repo.root);
  repo.config = [...repo.config.filter(entry => !now.includes(entry)), ...wanted];
}

module.exports = { syncGuard };
