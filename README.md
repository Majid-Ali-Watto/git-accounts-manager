<p align="center">
  <img src="media/icon.png" width="128" alt="Git Accounts Manager icon">
</p>

<h1 align="center">Git Accounts Manager</h1>

<p align="center">
  <b>Manage every Git account you use, and never push as the wrong one.</b><br>
  GitHub · GitLab · Bitbucket · Azure DevOps · Codeberg / Gitea / Forgejo · self-hosted
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager"><img src="https://vsmarketplacebadges.dev/version/majid-ali-watto.git-accounts-manager.svg?label=Marketplace" alt="Marketplace version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager"><img src="https://vsmarketplacebadges.dev/installs/majid-ali-watto.git-accounts-manager.svg" alt="Installs"></a>
  <a href="https://open-vsx.org/extension/majid-ali-watto/git-accounts-manager"><img src="https://img.shields.io/open-vsx/v/majid-ali-watto/git-accounts-manager?label=Open%20VSX" alt="Open VSX version"></a>
  <a href="https://github.com/Majid-Ali-Watto/git-accounts-manager/actions/workflows/ci.yml"><img src="https://github.com/Majid-Ali-Watto/git-accounts-manager/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License"></a>
</p>

<p align="center">
  <b><a href="https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager">Install from the VS Code Marketplace</a></b> ·
  <a href="https://open-vsx.org/extension/majid-ali-watto/git-accounts-manager">Open VSX</a> (VSCodium, Cursor, Windsurf, Gitpod)
</p>

Work and personal GitHub accounts, a client's GitLab, your team's Azure DevOps: each repo should push with the
right SSH key, commit with the right name and email, and use the right `gh` login. **Git Accounts Manager shows
which account the open repo uses, warns the moment anything points at a different one, and fixes it in one
click.**

![The Git Accounts Manager sidebar, showing This Repo with three problems, the accounts on each server, and every repo in the workspace](images/sidebar.png)

## Features

### See the account in the status bar

The status bar shows the account the repo pushes as. It turns amber when the SSH key, the commit email or the gh
login belongs to another account, and the tooltip lists what disagrees.

![Status bar tooltip listing the repo, its account, an unpushed commit with another email and what disagrees](images/status-bar.png)

### Fix everything in one click

**Fix all** points the repo's remotes at the account's SSH host, writes the account's name, email and signing key to the
repo's own git config, and switches gh, with one **Undo**. You can also change any one of them from the menu.

![The account menu with Fix all, Pushes as, Commits as, signing, unpushed commits, gh, project account and guard rows](images/menu.png)

### Its own sidebar, and a view in Source Control

The **Git Accounts Manager** icon in the activity bar opens three views. **This Repo** shows the remotes, the commit
identity, signing, gh and the project account, plus anything to fix. **Accounts** lists every account by server, with
buttons to use it for this repo, copy its public key, open the server's SSH key page or edit its identity. **Workspace
Repos** lists every repo in the open folders and fixes them all at once. The same accounts appear as **Git Accounts** in
the Source Control view.

![The Git Accounts view inside Source Control](images/scm.png)

### Stop mistakes in any terminal

The optional **commit and push guard** adds a check to the repo's git hooks: a commit with the wrong email, or a push as the
wrong account, is refused even when VS Code is closed. Already committed as someone else? **Fix unpushed commits** changes
their author, with Undo.

### Add an account in a few steps

Pick the server and the account. The setup creates an SSH key and host alias just for that account, checks the
server's host key with you, adds the public key (automatically on GitHub through gh, or by opening the server's
key page), tests it, and saves the commit name and email.

![Add an account: choosing GitHub, GitLab, Bitbucket, Azure DevOps, Codeberg or a self-hosted server](images/add-account.png)

### Works with the SSH setup you already have

Your `~/.ssh/config`, including `Include`d files, is read, and each host is tested with `ssh -T` to learn which
account its key signs in as. Azure DevOps and Bitbucket don't say who you are over SSH, so you name those
accounts once.

![Test SSH hosts: which account each SSH host signs in as](images/test-hosts.png)

### Pin projects and folders to accounts

- **`.git-account` file**: pins a repo to an account. It stays private (it's added to `.git/info/exclude`), or you
  can commit it so the whole team uses the right account.
- **Folder rules**: every repo under `~/work` uses your work account, with no file needed, in git itself too if you like.
- **Suggestions**: a new repo of an owner is offered the account you chose for the last one.
- **Clone as**: clones through the account's SSH host, with its identity already set.

### And more

- **Signed commits** with a key per account, SSH or GPG.
- **SSH key care**: see a key's age and passphrase, and replace it safely.
- **`glab` and `az`** signed in per account, in the terminals of its repos.
- **HTTPS remotes**: asks git's credential helper which account it uses.
- **Export and import** accounts, without keys or tokens.
- In English, Spanish and Simplified Chinese.

## Supported servers

| Server | Login learned over SSH | Public key added | Notes |
|---|---|---|---|
| GitHub | ✓ | automatically, through gh | gh switches with the repo |
| GitLab | ✓ | on the page it opens | subgroups supported |
| Bitbucket | name it once | on the page it opens | |
| Azure DevOps | name it once | on the page it opens | `v3/org/project/repo` remotes, RSA keys |
| Codeberg, Gitea, Forgejo | ✓ | on the page it opens | |
| GitHub Enterprise | ✓ | automatically, when gh is signed in there | gh switches with the repo |
| Self-hosted GitLab, Gitea | ✓ | on the server's page | add it under `gitAccountsManager.selfHostedServers` |

## Getting started

1. Install the extension from the [VS Code
   Marketplace](https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager) or [Open
   VSX](https://open-vsx.org/extension/majid-ali-watto/git-accounts-manager), then open a git repo.
2. Click the account in the status bar, or the **Git Accounts Manager** icon in the activity bar.
3. Choose **Add an account…** and follow the steps. Repeat for each account.
4. In a repo, choose **Set this project's account…**. Its remotes, the commit identity and gh switch to it.

Already have SSH hosts set up? Run **Test SSH hosts** and they are picked up.

## Requirements

- VS Code 1.90 or later, with the folder trusted (the extension stays off in Restricted Mode)
- `git` and OpenSSH (`ssh`, `ssh-keygen`, `ssh-keyscan`)
- For GitHub accounts: the [GitHub CLI](https://cli.github.com) (`gh`) 2.40 or later
- Optional: `glab` for GitLab, `az` for Azure DevOps, `gpg` for GPG signing

## Commands

| Command | What it does |
|---|---|
| `Git Accounts Manager: Account actions` | Opens the menu (same as clicking the status bar) |
| `Git Accounts Manager: Add an account…` | Guided setup for a new account on any server |
| `Git Accounts Manager: Set this project's account…` | Pins the repo to an account and applies it |
| `Git Accounts Manager: Push this repo as…` | Points the remote at another account's SSH host |
| `Git Accounts Manager: Clone a repository as…` | Clones through an account's SSH host |
| `Git Accounts Manager: Switch gh account…` | Changes gh's active GitHub account |
| `Git Accounts Manager: Test SSH hosts` | Shows which account each SSH host signs in as |
| `Git Accounts Manager: Remove an account…` | Removes its identity, SSH host and gh sign-in from this computer |
| `Git Accounts Manager: Fix this repo` | Everything in the repo uses its account |
| `Git Accounts Manager: Fix every repo in the workspace…` | The same for all repos in the open folders |
| `Git Accounts Manager: Commit and push guard…` | Checks commits and pushes in the repo's git hooks |
| `Git Accounts Manager: Fix unpushed commits by another account…` | Changes their author and committer |
| `Git Accounts Manager: Sign commits as an account…` | Chooses an SSH or GPG signing key |
| `Git Accounts Manager: Folder rules…` | One account for every repo in a folder |
| `Git Accounts Manager: SSH key of an account…` | Its passphrase, or a new key |
| `Git Accounts Manager: Sign in glab or az for an account…` | A sign-in of the account's own |
| `Git Accounts Manager: Export accounts…`, `Import accounts…` | Moves accounts to another computer |
| `Git Accounts Manager: Get started` | A short walkthrough |
| `Git Accounts Manager: Show log` | Opens the extension's log |

## Extension Settings

| Setting | Default | Description |
|---|---|---|
| `gitAccountsManager.identities` | `{}` | Commit name, email and signing key per account, keyed `host/login` (set from the menu) |
| `gitAccountsManager.folderAccounts` | `{}` | Account for every repo under a folder, e.g. `{"~/work": "gitlab.com/mona"}` |
| `gitAccountsManager.selfHostedServers` | `{}` | Your own servers, e.g. `{"git.example.com": "gitlab"}` |
| `gitAccountsManager.switchGhForProject` | `true` | Switch gh to a GitHub project's account when its window gains focus |
| `gitAccountsManager.suggestAccounts` | `true` | Offer the account an owner's other repos use |

## Privacy and security

- No telemetry, no npm dependencies, and no network calls except those that `git`, `ssh`, `ssh-keyscan`, `gh`, `glab` and
  `az` make.
- Your global git config is changed only if you turn on folder rules for git itself, after seeing the lines.
- Passwords and passphrases are only typed in terminals (gh, glab, az, ssh-keygen, ssh-add). The extension never reads a
  private key itself; `ssh-keygen` does, to say whether it has a passphrase.
- Host keys are never accepted blindly: GitHub's come from its API, and others' fingerprints are shown to you first.

See [SECURITY.md](SECURITY.md) for exactly what is read and written.

## Known issues

- `glab` and `az` follow the repo only in VS Code's terminals.
- In `~/.ssh/config`, `Match` blocks are read for `host` and `originalhost` names; other conditions (`exec`, `user`)
  aren't checked.
- The Spanish and Chinese texts are machine-translated. Corrections are welcome.

## Release notes

See the [changelog](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [user guide](docs/GUIDE.md).

## Author

Made by **Majid Ali**: [portfolio](https://majidev.netlify.app) · [GitHub](https://github.com/Majid-Ali-Watto)

## License

[MIT](LICENSE) © Majid Ali
