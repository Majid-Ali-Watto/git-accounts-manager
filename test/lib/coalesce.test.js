'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { coalesce } = require('../../src/lib/coalesce');

test('coalesce never overlaps, and calls during a run share one later run', async () => {
  let runs = 0;
  let active = 0;
  const go = coalesce(async () => {
    assert.equal(++active, 1);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return ++runs;
  });
  assert.deepEqual(await Promise.all([go(), go(), go(), go({ join: true })]), [1, 2, 2, 1]);
  assert.equal(await go(), 3);
});

test('coalesce runs again after a failure', async () => {
  let fail = true;
  const go = coalesce(async () => {
    if (fail) throw new Error('no');
    return 'yes';
  });
  const first = go();
  const second = go();
  await assert.rejects(first, /no/);
  await assert.rejects(second, /no/);
  fail = false;
  assert.equal(await go(), 'yes');
});
