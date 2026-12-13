# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

Git Accounts Manager: a VS Code extension (plain JavaScript, CommonJS, **no npm dependencies**) that shows and fixes
the account a repo pushes and commits as, on GitHub, GitLab, Bitbucket, Azure DevOps, Gitea/Forgejo and self-hosted
servers. It runs `git`, `ssh` and `gh` and reads `~/.ssh/config` (with Includes). User docs: `docs/GUIDE.md`.

## Commands

- `npm test`: unit tests (`node --test`, runs everything under `test/`)
- `npm run package`: builds `git-accounts-manager-<version>.vsix` with `scripts/package.sh` (needs `zip`, not vsce)
- Manual testing: press F5 in VS Code (`.vscode/launch.json`). There are no automated tests of the VS Code UI.
- Releasing: a GitHub release tagged `vX.Y.Z` runs `.github/workflows/publish.yml`, which publishes to the Visual
  Studio Marketplace and Open VSX with trusted publishing (steps in `CONTRIBUTING.md`). Never add registry tokens.

## Layout

- `src/extension.js`: `activate()`. Registers commands, the accounts view, events and file watchers. Nothing else.
- `src/accounts.js`: the `Accounts` class, which holds state (`endpoints`, `gh`, `repo`, `state`), `testHosts()`,
  `refresh()` and `onDidChange`. `src/repo.js` reads the open repo.
- `src/core/`: **pure** functions, one file per topic (`providers`, `ssh`, `remote`, `gh`, `project`, `identity`,
  `judge`, `common`). Consumers use `require('./core')`, which re-exports all of them.
- `src/lib/`: processes and files, without VS Code. `run.js` (`run(cmd, args, cwd, {timeout, env})` returns
  `{ok, out, err, missing}` and never rejects), `gh.js`, `ssh.js` and `sshConfig.js`.
- `src/ui/`: `statusBar.js` (`render()`, `md()`), `menu.js` with `menuRepo.js` (rows shared with `repoView.js`),
  `accountsView.js` (used by the sidebar's `gitAccountsManager.accounts` and Source Control's
  `gitAccountsManager.scmAccounts`), `repoView.js` (`gitAccountsManager.repo`), `terminal.js` (`inTerminal()`).
- `media/`: the Marketplace icon and the activity bar icon. `images/`: README screenshots and `logo-128.png` (the publisher logo).
- `scripts/package.sh` with `scripts/vsix-manifest.js`: the .vsix (the README's relative links become GitHub URLs).
- `src/actions/`: what the menu rows, view items and commands do, as functions taking `accounts` first.
- `src/setup/`: the "Add an account" steps (`index.js` runs them).
- `test/core/`: one `*.test.js` per core module, with `fixtures.js` for shared data. `test/lib/`: tests that use a
  temporary `HOME`.

## Concepts

- A **server** comes from `core.serverFor(hostName, selfHosted)`: `{host, kind, name, icon, keyType, ssh, port443,
  fingerprints, greeting, keyPage}`. `host` is the web host accounts are named by (`dev.azure.com` for
  `ssh.dev.azure.com`).
- An **account** is `{host, login}`. Compare accounts with `core.sameAccount()`. Settings keys are `host/login`;
  a bare login (no slash) means a github.com account.
- An **endpoint** is an SSH host (an alias from the config, or a server's own host name) with `{alias, server,
  explicit, ok, login}` from the last `ssh -T`. Azure DevOps and Bitbucket greet without a login, so the user names
  those accounts (`accounts.remember()`).
- gh only ever applies to github.com accounts.

## Rules

- Put parsing and decision logic in `src/core/` with tests. Keep `vscode` imports out of `core/` and `lib/`.
- Keep files focused, roughly under 200 lines. Split by topic when one grows past that.
- Avoid circular requires. `actions/` opens the add-account flow through
  `executeCommand('gitAccountsManager.addAccount')`, never by requiring `setup/`.
- Always run programs with `run()` (or a `lib/gh.js` / `lib/ssh.js` helper) and argument arrays. Never use a shell or build command strings.
- Never prompt for passwords, passphrases or tokens in VS Code UI. Those belong in terminals run by gh, ssh-keygen
  or ssh-add. A gh token may be read only to pass to gh as `GH_TOKEN`; never store, log or display it.
- Validate any login with `core.isLogin()` before it becomes part of a path, an ssh config block or git config.
- Escape values from git, gh or repo files with `md()` (`src/ui/statusBar.js`) before putting them in the Markdown tooltip.
- Write git config with `--local` only. Never touch global git config or overwrite existing SSH keys.
- Confirm with the user before writing `~/.ssh/config`. Never disable host key checking. A host key that isn't
  from GitHub's API is added only after showing its fingerprints (`actions/hostKeys.js`).
- Test fixtures must not contain real tokens (mask them as `gho_****`).
- When behaviour changes, update `docs/GUIDE.md`, `SECURITY.md` (if it reads or writes something new) and
  `CHANGELOG.md` under **Unreleased**.
- View menus in `package.json` match both accounts views: `view =~ /^gitAccountsManager\.(accounts|scmAccounts)$/`.
- Screenshots use demo accounts only, never real logins or emails.
- Style: 2-space indent, single quotes, semicolons, `'use strict'`, about 120 columns, JSDoc one-liners on functions.
