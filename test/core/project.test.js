'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { diskPath } = require('../../src/core/common');
const { parseProject, projectText, folderProject } = require('../../src/core/project');

test('parseProject reads the project file and says what is wrong with it', () => {
  assert.deepEqual(parseProject(projectText({ host: 'gitlab.com', login: 'me' })), { account: 'me', host: 'gitlab.com' });
  assert.deepEqual(parseProject('{"account": "office-me", "name": " Me ", "email": "me@office.example"}'),
    { account: 'office-me', name: 'Me', email: 'me@office.example' });
  assert.throws(() => parseProject('account: Me'), /isn't JSON/);
  assert.throws(() => parseProject('{"account": "bad login!"}'), /needs "account"/);
  assert.throws(() => parseProject('[]'), /needs "account"/);
  assert.throws(() => parseProject('{"account": "Me", "email": "nope"}'), /isn't an email/);
  assert.throws(() => parseProject('{"account": "Me", "host": "not a host"}'), /"host"/);
  assert.throws(() => parseProject('{"account": "octocat", "name": "Mona\\nLisa"}'), /control character/);
});

test('projectText keeps a name or email set by hand', () => {
  const text = projectText({ host: 'github.com', login: 'new' }, { account: 'old', host: 'gitlab.com', email: 'a@b.c' });
  assert.deepEqual(JSON.parse(text), { account: 'new', host: 'github.com', email: 'a@b.c' });
});

test('folderProject picks the longest folder rule that contains the repo', () => {
  const home = path.resolve('/home/me');
  const rules = { '~/work': 'gitlab.com/me', '~/work/client': { account: 'client-me', email: 'me@client.example' }, '~/bad': 'no way' };
  assert.deepEqual(folderProject(rules, path.join(home, 'work', 'app'), home), { account: 'me', host: 'gitlab.com', folder: '~/work' });
  assert.deepEqual(folderProject(rules, path.join(home, 'work', 'client', 'x'), home),
    { account: 'client-me', email: 'me@client.example', folder: '~/work/client' });
  assert.equal(folderProject(rules, path.join(home, 'workshop'), home), null);
  assert.match(folderProject(rules, path.join(home, 'bad'), home).error, /Folder rule for ~\/bad/);
  assert.equal(folderProject(undefined, home, home), null);
});

test('folderProject ignores case on Windows, like its file system', { skip: process.platform !== 'win32' && 'Windows paths' }, () => {
  assert.equal(folderProject({ 'c:\\Work': 'me' }, 'C:\\work\\app', 'C:\\Users\\me').account, 'me');
  assert.equal(folderProject({ '~/Work': 'me' }, 'C:\\Users\\me\\work\\app', 'c:\\users\\me').account, 'me');
});

test('diskPath writes only the drive letter as git does', () => {
  assert.deepEqual(['c:\\a\\b', 'c:/a', 'D:\\a', '/c:/a', 'c:name'].map(diskPath), ['C:\\a\\b', 'C:/a', 'D:\\a', '/c:/a', 'c:name']);
});
