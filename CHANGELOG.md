# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.1] - 2026-12-13

### Fixed
- The account menu opens at once. It used to wait for `gh auth status`, which asks GitHub and can take seconds; the menu
  now shows the current state and updates its rows if gh reports something different.

## [0.1.0] - 2026-12-13

First release.

### Added
- **Status bar item** showing the account the open repo pushes as, with a warning when the SSH host, commit
  identity or gh account disagree.
- **Account menu**: fix everything at once, push as another account, set the commit identity, switch gh, test SSH
  hosts.
- **Servers**: GitHub, GitLab (including subgroups), Bitbucket, Azure DevOps (including `v3/org/project/repo`
  remotes and RSA keys), Codeberg/Gitea/Forgejo, and self-hosted GitHub Enterprise, GitLab, Gitea or other servers
  (`gitAccountsManager.selfHostedServers`). Accounts are named by server and login, so the same username on two
  servers is two accounts.
- **Its own sidebar** (activity bar icon) with a **This Repo** view (origin, identity, gh, project account and the
  problems to fix) and an **Accounts** view. The accounts also show in Source Control as **Git Accounts**.
- Account actions in those views: use for this repo, copy public key, open SSH key settings, edit identity, test,
  and naming accounts that the server doesn't name.
- **`.git-account` project file** pinning a repo to one account.
- **Add an account** walkthrough: gh sign-in (github.com), SSH key and host, commit identity.
- **Clone a repository as…**: clones through the account's SSH host, with its identity and project file set.
- **Folder rules** (`gitAccountsManager.folderAccounts`): an account for every repo under a folder.
- **`Include` lines in `~/.ssh/config`** are followed (with `~`, relative paths and wildcards).
- **Host key trust** for servers other than GitHub: shows the scanned fingerprints and links the published ones.
- The extension refreshes when `~/.ssh/config`, `.git/config` or `.git-account` changes.

### Security
- The extension stays off in untrusted (Restricted Mode) and virtual workspaces.
- Logins are validated before they name a key file or an ssh config block, and host names as DNS names.
- Text from git, gh and project files is escaped in tooltips.
- Project files and folder rules refuse control characters in `name`.
