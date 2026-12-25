'use strict';
// The "This repo" rows of the menu and the sidebar: fix all, the remotes, commit identity and signing, commits to fix,
// gh, the project account and the guard.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const gh = require('../lib/gh');
const { SETTINGS } = require('../constants');
const apply = require('../actions/apply');
const identity = require('../actions/identity');
const ghAccount = require('../actions/ghAccount');
const remote = require('../actions/remote');
const project = require('../actions/project');
const { checkHttps } = require('../actions/httpsAccount');
const { fixCommits } = require('../actions/commits');
const { setSigning } = require('../actions/signing');
const { suggestion } = require('../actions/suggest');
const { toggleGuard } = require('../actions/guard');
const { addAccount } = require('../setup');

const { t } = core;
const dots = (...parts) => parts.filter(Boolean).join('  ·  ');

/** Call row(label, detail, action, {buttons}) for each row. Labels start with an icon; one in the detail is its state. */
function repoRows(accounts, row) {
  const { state: s, repo } = accounts;
  if (!repo) {
    row(`$(repo)  ${t('No git repo open')}`, t('Open a git repo, or a file in one, to see and set its account'),
      () => vscode.window.showInformationMessage(t('Open a folder in a git repo, or a file in one of its repos, first')));
    return void ghRow(accounts, row);
  }
  if (s.want && s.problems.length) {
    const label = accounts.label(s.want);
    row(`$(check-all)  ${s.problems.length === 1 ? t('Fix it: use {0} everywhere', label) : t('Fix all {0}: use {1} everywhere', s.problems.length, label)}`,
      `$(warning) ${dots(...s.problems)}`, () => apply.applyAccount(accounts, s.want));
  }
  remoteRows(accounts, row);
  identityRow(accounts, row);
  signingRow(accounts, row);
  if (s.commits.length) {
    row(`$(git-commit)  ${s.commits.length === 1 ? t('1 unpushed commit uses another email') : t('{0} unpushed commits use another email', s.commits.length)}`,
      `$(warning) ${dots([...new Set(s.commits.map(c => c.email))].join(', '), t('fix'))}`, () => fixCommits(accounts));
  }
  ghRow(accounts, row);
  projectRow(accounts, row);
  guardRow(accounts, row);
}

function remoteRows(accounts, row) {
  const { state: s, repo } = accounts;
  if (!s.server) {
    return void row(`$(repo-push)  ${t('Not on a known git host')}`,
      repo.remote ? t('{0} is {1}', repo.remoteName, core.displayRemote(repo.remote)) : t('This repo has no remote'),
      () => vscode.window.showInformationMessage(
        t('Add the server under {0} if it is a self-hosted GitHub, GitLab or Gitea', `${SETTINGS}.selfHostedServers`)));
  }
  const pinned = s.want && !core.sameAccount(s.want, s.account) && s.account;
  const where = t('{0} on {1} over {2}', s.slug ?? s.remote.path, s.server.name, s.via);
  // who a credential helper signs in as can only be asked
  const askable = s.https && !s.https.gh && s.https.helpers.length;
  const check = { iconPath: new vscode.ThemeIcon('question'), tooltip: t('Ask {0} which account it uses', s.https?.helpers.join(', ')), action: () => checkHttps(accounts) };
  row(`$(repo-push)  ${s.account ? t('Pushes as {0}', s.account.login) : t('Pushes as an unknown account')}`,
    pinned ? `$(warning) ${dots(t('The project uses {0}', s.want.login), t('change'))}` : dots(where, askable && !s.account ? t('check') : t('change')),
    askable && !s.account ? () => checkHttps(accounts) : () => remote.pushAs(accounts), askable ? { buttons: [check] } : {});
  for (const other of s.others.filter(o => o.server)) {
    const text = t('{0} on {1} over {2}', other.slug ?? other.remote.path, other.server.name, other.via);
    row(`$(git-branch)  ${other.login ? t('{0} pushes as {1}', other.name, other.login) : t('{0} pushes as an unknown account', other.name)}`,
      other.wrong ? `$(warning) ${dots(t('The project uses {0}', s.want.login), t('change'))}` : dots(text, t('change')),
      () => remote.pushAs(accounts, other.name));
  }
}

function identityRow(accounts, row) {
  const { state: s, repo } = accounts;
  const { want } = s;
  const wanted = want ? accounts.identityFor(want) : null;
  const differs = core.identityDiffers(repo, wanted);
  const label = want ? accounts.label(want) : '';
  const known = wanted?.name || wanted?.email;
  const detail = !want ? t('This repo\'s git config')
    : !known ? `$(info) ${dots(t('No name and email saved for {0} yet', label), t('set them'))}`
      : differs ? `$(warning) ${dots(t('{0} uses {1}', label, core.identityText(wanted)), t('switch'))}`
        : `$(check) ${t('Matches {0}', label)}`;
  row(`$(person)  ${t('Commits as {0}', `${repo.name || t('no name')} <${repo.email || t('no email')}>`)}`, detail,
    () => (differs ? identity.useIdentity(accounts, want) : want ? identity.editIdentity(accounts, want) : identity.pickIdentity(accounts)),
    want ? { buttons: [{ iconPath: new vscode.ThemeIcon('edit'), tooltip: t('Edit the name and email for {0}', label),
      action: () => identity.editIdentity(accounts, want) }] } : {});
}

/** Only where signing is used: by the repo, or by its account. */
function signingRow(accounts, row) {
  const { state: s, repo } = accounts;
  const key = s.want && accounts.identityFor(s.want)?.signingKey;
  if (!repo.signing.sign && !key) return;
  const change = { buttons: [{ iconPath: new vscode.ThemeIcon('edit'), tooltip: t('Choose the signing key'), action: () => setSigning(accounts, s.want) }] };
  row(`$(verified)  ${repo.signing.sign ? t('Signs commits with {0}', repo.signing.key || t('the default key')) : t('Doesn\'t sign commits')}`,
    s.signing ? `$(warning) ${dots(s.signing.problem, t('switch'))}` : key ? `$(check) ${t('Matches {0}', accounts.label(s.want))}` : dots(t('This repo\'s git config'), t('change')),
    () => (s.signing ? identity.useIdentity(accounts, s.want) : setSigning(accounts, s.want ?? undefined)), s.want ? change : {});
}

/** gh is laptop-wide; it is compared only when the repo's account is on GitHub. */
function ghRow(accounts, row) {
  const { gh: state } = accounts;
  if (state.missing && state.accounts.length === 0) return;
  if (!state.loaded) {
    return void row(`$(github)  ${t('Checking gh…')}`, t('Asking GitHub which accounts gh is signed in to'),
      () => accounts.ghLoaded.then(() => ghAccount.pickGh(accounts)));
  }
  const want = accounts.state?.want;
  const onGitHub = want && core.isGitHub(accounts.serverOf(want));
  const host = onGitHub ? want.host : 'github.com';
  const active = state.active[host];
  const variable = gh.tokenVariable(host);
  const differs = onGitHub && active && !core.same(active, want.login);
  const detail = state.error ? `$(error) ${state.error}`
    : variable ? `$(warning) ${t('{0} is set in VS Code\'s environment, so gh ignores switches', variable)}`
      : differs ? `$(warning) ${dots(t('This repo uses {0}', want.login), t('switch'))}`
        : onGitHub && active ? `$(check) ${t('Matches {0}', want.login)}` : dots(t('Used by gh pr, gh release and HTTPS pushes to GitHub'), t('switch'));
  const who = active ?? t('nobody');
  row(`$(github)  ${host === 'github.com' ? t('gh signed in as {0}', who) : t('gh signed in as {0} on {1}', who, host)}`, detail,
    () => (state.accounts.length === 0 ? addAccount(accounts)
      : differs && accounts.ghAccount(want) ? ghAccount.switchGh(accounts, want) : ghAccount.pickGh(accounts)));
}

function projectRow(accounts, row) {
  const pinned = accounts.repo.project;
  const source = pinned?.folder ? t('folder rule {0}', pinned.folder) : pinned?.file ? path.basename(pinned.file) : core.PROJECT_FILE;
  const buttons = pinned ? [
    { iconPath: new vscode.ThemeIcon('go-to-file'), tooltip: t('Open {0}', source), action: () => apply.openProjectFile(accounts) },
    ...(pinned.folder ? [] : [{ iconPath: new vscode.ThemeIcon('trash'), tooltip: t('Delete {0}', source), action: () => project.removeProject(accounts) }]),
  ] : [];
  const { want } = accounts.state;
  const label = pinned?.account ? accounts.label(want ?? { host: pinned.host ?? 'github.com', login: pinned.account }) : '';
  const suggested = suggestion(accounts);
  if (suggested) {
    return void row(`$(pin)  ${t('No project account')}`,
      `$(lightbulb) ${dots(t('Repos of {0} usually use {1}', suggested.owner, accounts.label(suggested.account)), t('use it'))}`,
      () => project.setProject(accounts, suggested.account));
  }
  row(`$(pin)  ${pinned?.account ? t('Project account: {0}', label) : t('No project account')}`,
    pinned?.error ? `$(error) ${pinned.error}`
      : pinned ? dots(t('From {0}', source), core.isGitHub(want && accounts.serverOf(want)) && t('gh follows it while this window is focused'), t('change'))
        : dots(t('Pin this repo to one account in a {0} file', core.PROJECT_FILE), t('set')),
    () => project.setProject(accounts), { buttons });
}

function guardRow(accounts, row) {
  const { guard, project: pinned } = accounts.repo;
  const waiting = guard && !pinned?.account;
  row(`$(shield)  ${guard === undefined ? t('Commit and push guard is off') : t('Commit and push guard is on')}`,
    guard === undefined ? dots(t('Stops commits and pushes as the wrong account, in any terminal'), t('turn on'))
      : guard === false ? `$(warning) ${dots(t('Its hooks are gone from this repo'), t('put them back'))}`
        : waiting ? `$(warning) ${t('It needs a project account to check against')}` : `$(check) ${t('Wrong commits and pushes are stopped')}`,
    () => (waiting ? project.setProject(accounts) : toggleGuard(accounts)));
}

module.exports = { repoRows };
