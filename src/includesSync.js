'use strict';
// Keeping git's own copy of the folder rules (lib/includes.js) in step with the settings, once the user turned it on.

const os = require('os');
const path = require('path');
const core = require('./core');
const { sync } = require('./lib/includes');

const ON = 'folderIncludes'; // global state

const includesOn = accounts => accounts.context.globalState.get(ON, false);

/** The rules git can follow, as [{folder, values}]: ones without mistakes whose account has something to set. */
function gitRules(accounts) {
  const rules = accounts.settings.get('folderAccounts', {}) ?? {};
  return Object.keys(rules).map(folder => {
    const root = path.resolve(folder.replace(/^~(?=$|[\\/])/, os.homedir()));
    const project = core.folderProject({ [folder]: rules[folder] }, root, os.homedir());
    if (!project?.account) return { folder, values: [] };
    const identity = core.identityFor(accounts.identities, { host: project.host ?? 'github.com', login: project.account }, project);
    return { folder, values: [
      ...(identity?.name ? [['user.name', identity.name]] : []),
      ...(identity?.email ? [['user.email', identity.email]] : []),
      ...(identity?.signingKey ? core.signingConfig(identity.signingKey) : []),
    ] };
  }).filter(rule => rule.values.length);
}

let last = Promise.resolve();

/** Write the rules for git when that is on; one at a time. */
function syncIncludes(accounts) {
  const now = last.then(() => includesOn(accounts) && sync(gitRules(accounts)));
  last = now.catch(() => {});
  return now;
}

async function setIncludes(accounts, on) {
  await accounts.context.globalState.update(ON, on);
  if (on) await syncIncludes(accounts);
  else await sync([]);
}

module.exports = { includesOn, setIncludes, gitRules, syncIncludes };
