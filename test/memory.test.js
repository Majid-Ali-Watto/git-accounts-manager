'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Memory } = require('../src/memory');

test('quick saves keep each other, though VS Code sends the older value back after confirming it', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const stored = {};
  const globalState = { get: (key, byDefault) => stored[key] ?? byDefault, update: async (key, value) => { stored[key] = value; } };
  const memory = new Memory({ globalState });
  memory.loadEndpoints = () => {}; // the part Accounts adds
  const logins = () => Object.entries(memory.probes).map(([alias, p]) => `${alias} ${p.login}`);
  await memory.remember('gh-me', 'me');
  const older = stored.sshProbes;
  await memory.remember('gh-work', 'work');
  stored.sshProbes = older;
  await memory.remember('gh-x', 'x');
  assert.deepEqual(logins(), ['gh-me me', 'gh-work work', 'gh-x x']);

  t.mock.timers.tick(10_000);
  stored.sshProbes = { other: { login: 'window' } }; // saved by another window
  assert.deepEqual(logins(), ['other window']);
});
