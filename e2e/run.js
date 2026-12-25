'use strict';
// Starts a real VS Code with only this extension, a home folder of its own and a workspace with two repos, and runs
// suite/ in it. VSCODE_VERSION picks the version (stable by default); on Linux without a display, use xvfb-run or HEADLESS=1.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runTests } = require('@vscode/test-electron');

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'gam-'))); // short: macOS limits socket paths
const at = (...parts) => path.join(home, ...parts);
const write = (file, text) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text);
};

// These hosts have no keys, so their tests fail, and the suite names their accounts itself.
write('.ssh/config', ['me', 'work'].map(name => `Host gh-${name}\n  HostName github.com\n  IdentityFile ~/.ssh/${name}\n`).join('\n'));
write('.gitconfig', '[user]\n\tname = Global\n\temail = global@x.example\n[init]\n\tdefaultBranch = main\n');
write('user/User/settings.json', JSON.stringify({
  'gitAccountsManager.identities': { 'github.com/me': { name: 'Me', email: 'me@x.example' }, 'github.com/work': { name: 'W', email: 'w@x.example' } },
  'gitAccountsManager.switchGhForProject': false,
  'security.workspace.trust.enabled': false, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoUpdate': false,
}));
const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: at('.config'), GIT_CONFIG_GLOBAL: at('.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GH_CONFIG_DIR: at('gh') };
for (const name of ['one', 'two']) {
  write(`w/${name}/.git-account`, JSON.stringify({ account: 'me' }));
  const git = (...args) => execFileSync('git', args, { cwd: at('w', name), env: { ...process.env, ...env } });
  git('init', '-q');
  git('remote', 'add', 'origin', `git@gh-work:o/${name}.git`);
}
write('w/one/readme.txt', 'x\n');

const headless = process.env.HEADLESS ? ['--ozone-platform=headless', '--disable-gpu'] : [];
// a hang says nothing by itself: stop VS Code (test-electron does so on SIGINT) and show what the extension host logged
const limit = setTimeout(() => {
  console.error('✖ No result in 4 minutes');
  const logs = fs.readdirSync(at('user', 'logs'), { recursive: true }).filter(file => /(exthost|renderer|main)\.log$/.test(file));
  for (const file of logs) console.error(`--- ${file}\n${fs.readFileSync(at('user', 'logs', file), 'utf8').split('\n').slice(-40).join('\n')}`);
  process.exitCode = 1;
  process.emit('SIGINT');
}, 4 * 60_000);
runTests({
  vscodeExecutablePath: process.env.VSCODE_PATH, // an unpacked VS Code, instead of downloading one
  version: process.env.VSCODE_VERSION || 'stable',
  extensionDevelopmentPath: path.join(__dirname, '..'),
  extensionTestsPath: path.join(__dirname, 'suite'),
  extensionTestsEnv: env,
  launchArgs: [at('w'), `--user-data-dir=${at('user')}`, `--extensions-dir=${at('ext')}`, '--disable-extensions', '--skip-welcome', '--skip-release-notes',
    '--use-mock-keychain', '--use-inmemory-secretstorage', // macOS asks about the keychain when the home folder has none
    ...(process.platform === 'linux' && process.env.CI ? ['--no-sandbox'] : []), ...headless],
}).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => (clearTimeout(limit), fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })));
