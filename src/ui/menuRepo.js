'use strict';
// The menu's "This repo" rows: fix all, origin, commit identity, gh and the project account.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const identity = require('../actions/identity');
const ghAccount = require('../actions/ghAccount');
const remote = require('../actions/remote');
const project = require('../actions/project');
const { addAccount } = require('../setup');

function repoRows(accounts, row) {
  const { state: s, repo } = accounts;
  const tell = text => () => vscode.window.showInformationMessage(text);
  const noRepo = tell('Open a folder in a git repo first');
  if (!repo) {
    row('$(repo)  No git repo open', 'Open a folder in a git repo to see and set its account', noRepo);
    return void ghRow(accounts, row);
  }
  if (s.want && s.problems.length) {
    row(`$(check-all)  Fix ${s.problems.length === 1 ? 'it' : `all ${s.problems.length}`}: use ${accounts.label(s.want)} everywhere`,
      `$(warning) ${s.problems.join('  ·  ')}`, () => project.applyAccount(accounts, s.want));
  }
  originRow(accounts, row, tell);
  identityRow(accounts, row);
  ghRow(accounts, row);
  projectRow(accounts, row);
}

function originRow(accounts, row, tell) {
  const { state: s, repo } = accounts;
  if (!s.server) {
    return void row('$(repo-push)  Not on a known git host', repo.remote ? `origin is ${repo.remote}` : 'This repo has no origin remote',
      tell('Add the server under gitAccountsManager.selfHostedServers if it is a self-hosted GitHub, GitLab or Gitea'));
  }
  const pinned = s.want && !core.sameAccount(s.want, s.account) && s.account;
  row(`$(repo-push)  Pushes as ${s.account ? s.account.login : 'an unknown account'}`,
    `${pinned ? `$(warning) The project uses ${s.want.login}` : `${s.slug ?? s.remote.path} on ${s.server.name} over ${s.via}`}  ·  change`,
    () => remote.pushAs(accounts));
}

function identityRow(accounts, row) {
  const { state: s, repo } = accounts;
  const want = s.want;
  const wanted = want ? accounts.identityFor(want) : null;
  const now = `${repo.name || 'no name'} <${repo.email || 'no email'}>`;
  const differs = wanted && (!core.same(repo.email, wanted.email) || (wanted.name && repo.name !== wanted.name));
  const label = want ? accounts.label(want) : '';
  const detail = !want ? 'This repo\'s git config'
    : !wanted ? `$(info) No name and email saved for ${label} yet  ·  set them`
      : differs ? `$(warning) ${label} uses ${wanted.name ?? repo.name} <${wanted.email}>  ·  switch`
        : `$(check) Matches ${label}`;
  row(`$(person)  Commits as ${now}`, detail,
    () => (differs ? identity.useIdentity(accounts, want) : want ? identity.editIdentity(accounts, want) : identity.pickIdentity(accounts)),
    want ? { buttons: [{ iconPath: new vscode.ThemeIcon('edit'), tooltip: `Edit the name and email for ${label}`,
      action: () => identity.editIdentity(accounts, want) }] } : {});
}

/** gh is laptop-wide; it is compared only when the repo's account is on github.com. */
function ghRow(accounts, row) {
  const { gh } = accounts;
  if (gh.missing && gh.accounts.length === 0) return;
  const want = accounts.state?.want;
  const onGitHub = want && core.same(want.host, 'github.com');
  const differs = onGitHub && gh.active && !core.same(gh.active, want.login);
  const detail = gh.error ? `$(error) ${gh.error}`
    : process.env.GH_TOKEN ? '$(warning) GH_TOKEN is set in VS Code\'s environment, so gh ignores switches'
      : differs ? `$(warning) This repo uses ${want.login}  ·  switch`
        : onGitHub ? `$(check) Matches ${want.login}` : 'Used by gh pr, gh release and HTTPS pushes to GitHub  ·  switch';
  row(`$(github)  gh signed in as ${gh.active ?? 'nobody'}`, detail,
    () => (gh.accounts.length === 0 ? addAccount(accounts)
      : differs && gh.accounts.some(a => core.same(a.login, want.login)) ? ghAccount.switchGh(accounts, want.login)
        : ghAccount.pickGh(accounts)));
}

function projectRow(accounts, row) {
  const pinned = accounts.repo.project;
  const source = pinned?.folder ? `folder rule ${pinned.folder}` : pinned?.file ? path.basename(pinned.file) : core.PROJECT_FILE;
  const buttons = pinned ? [
    { iconPath: new vscode.ThemeIcon('go-to-file'), tooltip: `Open ${source}`, action: () => project.openProjectFile(accounts) },
    ...(pinned.folder ? [] : [{ iconPath: new vscode.ThemeIcon('trash'), tooltip: `Delete ${source}`,
      action: () => project.removeProject(accounts) }]),
  ] : [];
  const label = pinned?.account ? accounts.label(accounts.state.want ?? { host: pinned.host ?? 'github.com', login: pinned.account }) : '';
  row(pinned?.account ? `$(pin)  Project account: ${label}` : '$(pin)  No project account',
    pinned?.error ? `$(error) ${pinned.error}`
      : pinned ? `From ${source}${core.same(accounts.state.want?.host, 'github.com') ? '; gh follows it while this window is focused' : ''}  ·  change`
        : `Pin this repo to one account in a ${core.PROJECT_FILE} file  ·  set`,
    () => project.setProject(accounts), { buttons });
}

module.exports = { repoRows };
