<p align="center">
  <img src="media/icon.png" width="128" alt="Git Accounts Manager icon">
</p>

<h1 align="center">Git Accounts Manager</h1>

<p align="center">
  <b>Manage every Git account you use, and never push as the wrong one.</b><br>
  GitHub · GitLab · Bitbucket · Azure DevOps · Codeberg / Gitea / Forgejo · self-hosted
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager"><img src="https://img.shields.io/visual-studio-marketplace/v/majid-ali-watto.git-accounts-manager?label=Marketplace" alt="Marketplace version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager"><img src="https://img.shields.io/visual-studio-marketplace/i/majid-ali-watto.git-accounts-manager" alt="Installs"></a>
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

![The Git Accounts Manager sidebar, showing This Repo with three problems and the accounts on each server](images/sidebar.png)

## Features

### See the account in the status bar

The status bar shows the account the repo pushes as. It turns amber when the SSH key, the commit email or the gh
login belongs to another account, and the tooltip lists what disagrees.

![Status bar tooltip listing the repo, its account and what disagrees](images/status-bar.png)

### Fix everything in one click

**Fix all** points `origin` at the account's SSH host, writes the account's name and email to the repo's own git
config (never your global one), and switches gh. You can also change any one of them from the menu.

![The account menu with Fix all, Pushes as, Commits as, gh and Project account rows](images/menu.png)

### Its own sidebar, and a view in Source Control

The **Git Accounts Manager** icon in the activity bar opens two views. **This Repo** shows origin, the commit
identity, gh and the project account, plus anything to fix. **Accounts** lists every account by server, with
buttons to use it for this repo, copy its public key, open the server's SSH key page or edit its identity. The same
accounts appear as **Git Accounts** in the Source Control view.

![The Git Accounts view inside Source Control](images/scm.png)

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
- **Folder rules**: every repo under `~/work` uses your work account, with no file needed.
- **Clone as**: clones through the account's SSH host, with its identity already set.

## Supported servers

| Server | Login learned over SSH | Public key added | Notes |
|---|---|---|---|
| GitHub | ✓ | automatically, through gh | gh switches with the repo |
| GitLab | ✓ | on the page it opens | subgroups supported |
| Bitbucket | name it once | on the page it opens | |
| Azure DevOps | name it once | on the page it opens | `v3/org/project/repo` remotes, RSA keys |
| Codeberg, Gitea, Forgejo | ✓ | on the page it opens | |
| Self-hosted GitHub Enterprise, GitLab, Gitea | ✓ | on the server's page | add it under `gitAccountsManager.selfHostedServers` |

## Getting started

1. Install the extension from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=majid-ali-watto.git-accounts-manager) or
   [Open VSX](https://open-vsx.org/extension/majid-ali-watto/git-accounts-manager), then open a git repo.
2. Click the account in the status bar, or the **Git Accounts Manager** icon in the activity bar.
3. Choose **Add an account…** and follow the steps. Repeat for each account.
4. In a repo, choose **Set this project's account…**. origin, the commit identity and gh switch to it.

Already have SSH hosts set up? Run **Test SSH hosts** and they are picked up.

## Requirements

- VS Code 1.90 or later, with the folder trusted (the extension stays off in Restricted Mode)
- `git` and OpenSSH (`ssh`, `ssh-keygen`, `ssh-keyscan`)
- For GitHub accounts: the [GitHub CLI](https://cli.github.com) (`gh`) 2.40 or later

## Commands

| Command | What it does |
|---|---|
| `Git Accounts Manager: Account actions` | Opens the menu (same as clicking the status bar) |
| `Git Accounts Manager: Add an account…` | Guided setup for a new account on any server |
| `Git Accounts Manager: Set this project's account…` | Pins the repo to an account and applies it |
| `Git Accounts Manager: Push this repo as…` | Points origin at another account's SSH host |
| `Git Accounts Manager: Clone a repository as…` | Clones through an account's SSH host |
| `Git Accounts Manager: Switch gh account…` | Changes gh's active GitHub account |
| `Git Accounts Manager: Test SSH hosts` | Shows which account each SSH host signs in as |

## Extension Settings

| Setting | Default | Description |
|---|---|---|
| `gitAccountsManager.identities` | `{}` | Commit name and email per account, keyed `host/login` (set from the menu) |
| `gitAccountsManager.folderAccounts` | `{}` | Account for every repo under a folder, e.g. `{"~/work": "gitlab.com/mona"}` |
| `gitAccountsManager.selfHostedServers` | `{}` | Your own servers, e.g. `{"git.example.com": "gitlab"}` |
| `gitAccountsManager.switchGhForProject` | `true` | Switch gh to a GitHub project's account when its window gains focus |

## Privacy and security

- No telemetry, no npm dependencies, and no network calls except those that `git`, `ssh`, `ssh-keyscan` and `gh`
  make.
- Passwords and passphrases are only typed in terminals (gh, ssh-keygen, ssh-add). Private keys are never read.
- Host keys are never accepted blindly: GitHub's come from its API, and others' fingerprints are shown to you first.

See [SECURITY.md](SECURITY.md) for exactly what is read and written.

## Known issues

- Only the `origin` remote is checked.
- gh switching is for github.com only; GitLab's `glab` and Azure's `az` aren't switched.
- `Match` blocks in `~/.ssh/config` are skipped.

## Release notes

See the [changelog](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [user guide](docs/GUIDE.md).

## Author

Made by **Majid Ali**: [portfolio](https://majidev.netlify.app) · [GitHub](https://github.com/Majid-Ali-Watto)

## License

[MIT](LICENSE) © Majid Ali
