# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

Git Accounts Manager: a VS Code extension (plain JavaScript, CommonJS, **no npm dependencies**) that shows and fixes
the account a repo pushes and commits as, on GitHub, GitLab, Bitbucket, Azure DevOps, Gitea/Forgejo and self-hosted
servers. It runs `git`, `ssh`, `gh`, `glab` and `az` and reads `~/.ssh/config` (with Includes). User docs: `docs/GUIDE.md`.

## Commands

- `npm test`: unit tests (`node --test`, runs everything under `test/`)
- `npm run package`: builds `git-accounts-manager-<version>.vsix` with `scripts/package.sh` (needs `zip`, not vsce)
- `npm test --prefix e2e` (after `npm ci --prefix e2e`): the extension in a real VS Code; `HEADLESS=1` opens no window and
  `VSCODE_PATH` uses an installed copy. CI runs it on Linux, Windows and macOS.
- Manual testing: press F5 in VS Code (`.vscode/launch.json`).
- Releasing: a GitHub release tagged `vX.Y.Z` runs `.github/workflows/publish.yml`, which publishes to the Visual
  Studio Marketplace and Open VSX with trusted publishing (steps in `CONTRIBUTING.md`). Never add registry tokens.

## Layout

- `src/extension.js`: `activate()`. Registers the views, events and file watchers; `src/commands.js` the commands.
  Nothing else.
- `src/accounts.js`: the `Accounts` class, which holds state (`endpoints`, `gh`, `repo`, `state`), `update()` (the repo
  only, quick), `refresh()` (then gh, which asks GitHub), `onDidChange` and `forRepo(root)`: the same accounts with
  another repo as the open one. It extends `Memory` (`src/memory.js`, what is kept in global state).
- `src/repo.js` reads a repo, `src/hostTests.js` tests SSH hosts, `src/followProject.js` switches gh and sets glab's and
  az's folders, `src/guardSync.js` and `src/includesSync.js` keep the guard and git's folder rules in step, `src/log.js` is
  the output channel.
- `src/core/`: **pure** functions, one file per topic (`providers`, `ssh`, `remote`, `gh`, `project`, `identity`,
  `judge`, `common`, `config`, `signing`, `commits`, `guard`, `suggest`, `transfer`, `l10n`). Consumers use `require('./core')`, which re-exports all of them.
- `src/lib/`: processes and files, without VS Code. `run.js` (`run(cmd, args, cwd, {timeout, env})` returns
  `{ok, out, err, missing, timedOut}` and never rejects), `gh.js`, `ssh.js`, `sshConfig.js`, `coalesce.js` (merges
  overlapping runs) and `projectFile.js` (the only place that writes `.git-account`), `hooks.js`,
  `history.js` (rewrites commits), `includes.js` (the only place that writes global git config), `findRepos.js`, `cliProfiles.js`.
- `src/ui/`: `statusBar.js` (`render()`, `md()`), `menu.js` with `menuRepo.js` (rows shared with `repoView.js`),
  `accountsView.js` (used by the sidebar's `gitAccountsManager.accounts` and Source Control's
  `gitAccountsManager.scmAccounts`), `repoView.js` (`gitAccountsManager.repo`), `reposView.js` (`gitAccountsManager.repos`), `terminal.js` (`inTerminal()`).
- `media/`: the Marketplace icon and the activity bar icon. `images/`: README screenshots and `logo-128.png` (the
  publisher logo).
- `scripts/package.sh` with `scripts/vsix-manifest.js`: the .vsix (the README's relative links become GitHub URLs).
- `src/actions/`: what the menu rows, view items and commands do, as functions taking `accounts` first.
- `src/setup/`: the "Add an account" steps (`index.js` runs them).
- `l10n/bundle.l10n.<language>.json` and `package.nls*.json`: translations.
- `test/core/`: one `*.test.js` per core module, with `fixtures.js` for shared data. `test/lib/`: tests that use a
  temporary `HOME`. `test/accounts.test.js` and `test/features.test.js`: state and actions with `test/vscodeStub.js` and
  fake `gh` and `ssh` scripts.
- `.github/publish-tools/`: the locked `vsce` and `ovsx` that `publish.yml` uses; not part of the extension.

## Concepts

- A **server** comes from `core.serverFor(hostName, selfHosted)`: `{host, kind, name, icon, keyType, ssh, port443,
  fingerprints, greeting, keyPage}`. `host` is the web host accounts are named by (`dev.azure.com` for
  `ssh.dev.azure.com`).
- An **account** is `{host, login}`. Compare accounts with `core.sameAccount()`. Settings keys are `host/login`;
  a bare login (no slash) means a github.com account.
- An **endpoint** is an SSH host (an alias from the config, or a server's own host name) with `{alias, server,
  explicit, ok, login}` from the last `ssh -T`. Azure DevOps and Bitbucket greet without a login, so the user names
  those accounts (`accounts.remember()`).
- gh applies to GitHub accounts only (`core.isGitHub(server)`: github.com and Enterprise), with one active account per host.
- The **guard** is a script in `.git/git-accounts-manager/` that the repo's hooks call. What it expects is in the repo's own
  git config (`git-accounts-manager.*`), written by `guardSync.js`; it must work without VS Code or Node.

## Rules

- Put parsing and decision logic in `src/core/` with tests. Keep `vscode` imports out of `core/` and `lib/`.
- Keep files focused, roughly under 200 lines. Split by topic when one grows past that.
- Avoid circular requires. `actions/` opens the add-account flow through
  `executeCommand('gitAccountsManager.addAccount')`, never by requiring `setup/`.
- Always run programs with `run()` (or a `lib/gh.js` / `lib/ssh.js` helper) and argument arrays. Never use a shell or
  build command strings.
- Never prompt for passwords, passphrases or tokens in VS Code UI. Those belong in terminals run by gh, ssh-keygen
  or ssh-add. A gh token may be read only to pass to gh as `GH_TOKEN`; never store, log or display it.
- Validate any login with `core.isLogin()` before it becomes part of a path, an ssh config block or git config.
- Escape values from git, gh or repo files with `md()` (`src/ui/statusBar.js`) before putting them in the Markdown tooltip.
- Write git config with `--local` only. The one exception is `lib/includes.js`: `includeIf` lines in the global config,
  after the user confirmed them, and only ever its own lines. Never overwrite existing SSH keys.
- Save remembered state through `Memory.save()`: `globalState` can briefly return an older value after two quick saves.
- Every text the user sees goes through `core.t('plain string {0}', value)`, with a translation in every `l10n/` bundle
  (`test/l10n.test.js` checks). No template strings in `t()`.
- Confirm with the user before writing `~/.ssh/config`. Never disable host key checking. A host key that isn't
  from GitHub's API is added only after showing its fingerprints (`actions/hostKeys.js`).
- Show a remote URL only through `core.displayRemote()`, and program errors that may hold one through
  `core.hideCredentials()`: people put tokens in URLs. Show an identity with `core.identityText()` (either part can be missing).
- Test fixtures must not contain real tokens (mask them as `gho_****`).
- When behaviour changes, update `docs/GUIDE.md`, `SECURITY.md` (if it reads or writes something new) and
  `CHANGELOG.md` under **Unreleased**.
- View menus in `package.json` match both accounts views: `view =~ /^gitAccountsManager\.(accounts|scmAccounts)$/`.
- Screenshots use demo accounts only, never real logins or emails.
- Style: 2-space indent, single quotes, semicolons, `'use strict'`, about 120 columns, JSDoc one-liners on functions.
