'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('readAliases follows Include lines: ~, relative paths, wildcards, nesting and loops', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gag-home-'));
  const { HOME, USERPROFILE } = process.env;
  Object.assign(process.env, { HOME: home, USERPROFILE: home }); // constants.js reads the home folder when it is first required
  try {
    const ssh = path.join(home, '.ssh');
    fs.mkdirSync(path.join(ssh, 'config.d'), { recursive: true });
    fs.writeFileSync(path.join(ssh, 'config'), 'Include config.d/*\nInclude ~/.ssh/extra "~/.ssh/missing"\nHost github-me\n  HostName github.com\n');
    fs.writeFileSync(path.join(ssh, 'config.d', 'a-work'), 'Host gitlab-work\n  HostName gitlab.com\nHost github-me\n  HostName other.example\n');
    fs.writeFileSync(path.join(ssh, 'config.d', 'b-loop'), 'Include ~/.ssh/config\n');
    fs.writeFileSync(path.join(ssh, 'extra'), 'Host azure-work\n  HostName ssh.dev.azure.com\n');
    const { readAliases } = require('../../src/lib/sshConfig');
    assert.deepEqual(readAliases(), [
      { alias: 'gitlab-work', hostName: 'gitlab.com' },
      { alias: 'github-me', hostName: 'other.example' }, // the included file is read where the Include stands, first
      { alias: 'azure-work', hostName: 'ssh.dev.azure.com' },
    ]);
  } finally {
    for (const [name, value] of Object.entries({ HOME, USERPROFILE })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
});
