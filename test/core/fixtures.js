'use strict';
// Shared test data: SSH endpoints for accounts on GitHub, GitLab and Azure DevOps, and saved identities.

const { serverFor } = require('../../src/core/providers');

const github = serverFor('github.com');
const endpoints = {
  'github-personal': { alias: 'github-personal', server: github, ok: true, login: 'Me' },
  'github-work': { alias: 'github-work', server: github, ok: true, login: 'office-me' },
  'github.com': { alias: 'github.com', server: github, ok: false, login: null },
  'gitlab-me': { alias: 'gitlab-me', server: serverFor('gitlab.com'), ok: true, login: 'me' },
  'azure-work': { alias: 'azure-work', server: serverFor('ssh.dev.azure.com'), ok: true, login: 'work' },
  'azure-unnamed': { alias: 'azure-unnamed', server: serverFor('ssh.dev.azure.com'), ok: true, login: null },
};
const identities = {
  me: { name: 'Me', email: 'me@home.example' }, // older key: a github.com login
  'gitlab.com/me': { name: 'Me', email: 'me@gitlab.example' },
};

module.exports = { endpoints, identities };
