# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-25

### Added
- **Commit and push guard**: optional git hooks that refuse a commit with the wrong email, or a push as the wrong
  account, in any terminal.
- **Fix unpushed commits by another account…**: changes their author and committer, with Undo.
- **Sign commits as an account…**: an SSH or GPG signing key per account.
- **Workspace Repos** view: every repo in the open folders, with **Fix every repo in the workspace…**.
- **Folder rules…** without editing JSON, and optionally in git itself through `includeIf`.
- A repo is offered the account you chose for its owner's other repos (`gitAccountsManager.suggestAccounts`).
- All remotes are checked, not only origin, and the one git pushes to is found as git does it.
- HTTPS remotes: git's credential configuration is read, and its helper can be asked which account it uses.
- GitHub Enterprise through gh: signing in, adding the SSH key, and switching with the repo.
- **Sign in glab or az for an account…**: a sign-in per account, used by VS Code's terminals in its repos.
- **SSH key of an account…**: its age and passphrase, and replacing it with a new key.
- **Export accounts…** and **Import accounts…**, without keys or tokens.
- A **Get started** walkthrough, and texts in Spanish and Simplified Chinese.
- `Match host` and `Match originalhost` blocks in the ssh config are read.
- **Undo** on the message after **Fix all**, **Use for this repo** and **Set this project's account**: puts back origin,
  the commit identity, `.git-account` and gh's account.
- **Remove an account…** (menu, accounts view, Command Palette): removes its saved identity, the SSH host the setup added
  and its gh sign-in, after showing what goes. Key files stay.
- **Show log**: an output channel with failed SSH tests, gh errors and, at debug level, every program that fails.
- Picking a failed host in **Test SSH hosts** offers fixes: ssh-add, copying the key, the SSH config, testing again.
- Repos nested in the open folder: the active file's own repo is shown.

### Changed
- The repo's state shows at once instead of after `gh auth status`; views show progress instead of "No git repo open".
- Fewer processes and requests: overlapping refreshes are merged, changing editors within a repo reads nothing again,
  gh is read when its config changes instead of on every focus, and signing in no longer polls GitHub.
- SSH hosts are tested again by themselves when their key or settings change. Accounts known only from an earlier test
  say "last test failed".
- `gitAccountsManager.switchGhForProject` is a user setting; a value in a workspace's settings no longer counts.
- Rows that need attention have a warning icon, not only a colour, and are described to screen readers.

### Fixed
- An HTTPS remote is no longer taken for gh's account when gh isn't git's credential helper.
- Adding a second account no longer splits the first one's comment from its block in `~/.ssh/config`, which kept **Remove an
  account…** from finding it. Blocks already split are recognised.
- Folder rules on Windows match whatever the case of the drive letter and folder names.
- Naming two SSH hosts quickly after each other no longer loses one of the names.
- origin's push URL (`remote.origin.pushurl`) decides which account a repo pushes as, and is the one that gets changed.
- A malformed user name in origin's URL no longer stops every refresh.
- **Fix all** no longer reports success when `.git-account` can't be read.
- Identities with only a name or only an email no longer show `<undefined>` or a lasting warning.
- Accounts no longer disappear when GitHub doesn't answer gh in time.

### Security
- A token in origin's URL (`https://<token>@…`) is no longer shown as the account or saved to the settings, and
  credentials in URLs are hidden in messages and the log.
- `.git-account` is never written through a symbolic link, which a cloned repo could point at any file.
- CI actions are pinned to commits, and the publishing tools are installed from a lockfile without install scripts.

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
