# GitHub Accounts

A VS Code extension for a laptop with more than one GitHub account (office and personal, say). It shows in the
status bar which account the open repo pushes as, turns amber when something disagrees with it, and fixes that
in a click.

A repo's account is decided in three places that drift apart:

| What | Where | Decides |
|---|---|---|
| SSH host alias | `origin` URL, e.g. `git@github-personal:me/app.git`, and `~/.ssh/config` | which key pushes |
| Commit identity | the repo's `user.name` / `user.email` | who the commits are by |
| gh account | `gh auth switch` | who `gh pr`, `gh release`… act as (and HTTPS pushes) |

## What it does

- **Status bar**: the login the repo pushes as. Amber with a warning when gh is signed in as someone else, the
  commit email isn't that login's, or GitHub refuses the alias's key. The tooltip lists the details.
- **Click it** for:
  - *Set this project's account…*: writes a `.github-account` file (below) and makes origin, the commit
    identity and gh all use that account.
  - *Use … everywhere in this project*: the same fix again whenever something has drifted from the file.
  - *Switch gh to …*: `gh auth switch` to the repo's account (offered when they differ).
  - *Commit as … in this repo*: sets `user.name` and `user.email` in the repo's own config, never the global one.
  - *Push this repo as…*: points `origin` at the SSH alias whose key belongs to the chosen login.
  - *Commit name and email for …*: remembered per login (`githubAccounts.identities` in your user settings).
  - *Switch gh account…*, *Test SSH hosts* (`ssh -T` each alias), *Sign in another gh account*, *Open SSH config*.

## Project account

A `.github-account` file in a repo's root names the account the project uses:

```json
{
  "account": "octocat",
  "name": "Mona Lisa",
  "email": "mona@example.com"
}
```

`name` and `email` are optional; without them the identity saved for that login is used. With the file:

- the status bar shows the project's account and warns when origin, the commit identity or gh disagree with it;
- gh, which has one account for the whole laptop, switches to it whenever that window gains focus
  (`githubAccounts.switchGhForProject`, on by default);
- the file is added to the repo's `.git/info/exclude`, since logins are personal. To share it with the
  team, take that line out and commit it.

It finds the accounts itself: the aliases in `~/.ssh/config` whose `HostName` is `github.com` or
`ssh.github.com` (plus `github.com`), each tested once with `ssh -T` to learn its login, and the accounts
`gh auth status` lists. Nothing is stored but those logins and the identities you enter; it never reads tokens or keys.

## Setup

You need `git` and `ssh`, and the [GitHub CLI](https://cli.github.com) (`gh` 2.40 or later).

**Add a GitHub account…** (in the menu, or "Set up your first GitHub account" when there is none yet) walks through it:

1. **Sign in**: `gh auth login` in a terminal, through the browser. Sign in as the account you are adding: if
   the browser is signed in to another one, use a private window. Or pick an account gh already knows.
2. **SSH key** (optional): `ssh-keygen` makes `~/.ssh/github_<login>` and asks in the terminal for a passphrase.
   Empty means none. A `Host github-<login>` block (port 443) goes into `~/.ssh/config`, shown before it is
   written, above any `Host *`. gh adds the public key to the account (asking once for permission to) and
   `ssh -T` checks it, offering `ssh-add` for a key with a passphrase. GitHub's host keys come from its API
   when `known_hosts` lacks them.
3. **Commit name and email**: from the GitHub profile; GitHub's private noreply address is suggested.
4. **This repo**: optionally sets it as the open repo's project account.

Passphrases and tokens never pass through the extension: gh, ssh-keygen and ssh-add ask for them in the terminal.
Existing keys are never replaced.

Already have SSH aliases? They are found on their own, one per account:

```
Host github-work
  HostName ssh.github.com
  Port 443
  IdentityFile ~/.ssh/github_work
```

## Install

```sh
npm run package                                   # builds github-accounts-<version>.vsix (needs zip)
code --install-extension github-accounts-0.1.0.vsix
```

There are no npm dependencies, so there is no `npm install` step. Tests: `npm test` (Node's own test runner).

## Limits

- Only the `origin` remote and github.com (not GitHub Enterprise) are read.
- `Include` and `Match` blocks in the ssh config are skipped.
- If `GH_TOKEN` is set in VS Code's environment, gh uses it and ignores the account switch; the status bar says so.
