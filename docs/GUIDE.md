# User guide

This guide covers everything the extension does. For a short overview, see the [README](../README.md).

## Contents

- [Supported servers](#supported-servers)
- [How it decides the account](#how-it-decides-the-account)
- [Adding an account](#adding-an-account)
- [The status bar](#the-status-bar)
- [The menu](#the-menu)
- [The sidebar and the accounts views](#the-sidebar-and-the-accounts-views)
- [Project account (`.git-account`)](#project-account-git-account)
- [Folder rules](#folder-rules)
- [Cloning as an account](#cloning-as-an-account)
- [Commands](#commands)
- [Settings](#settings)
- [Existing SSH setups](#existing-ssh-setups)
- [Moving from GitHub Accounts](#moving-from-github-accounts)
- [Troubleshooting](#troubleshooting)

## Supported servers

| Server | SSH hosts it recognises | Learns the login over SSH | Key added | Key type |
|---|---|---|---|---|
| GitHub | `github.com`, `ssh.github.com` (443) | yes | automatically, through gh | ed25519 |
| GitLab | `gitlab.com`, `altssh.gitlab.com` (443) | yes | by you, on the page it opens | ed25519 |
| Bitbucket | `bitbucket.org`, `altssh.bitbucket.org` (443) | no (you name it) | by you | ed25519 |
| Azure DevOps | `ssh.dev.azure.com`, `vs-ssh.visualstudio.com` | no (you name it) | by you | RSA 4096 (Azure needs RSA) |
| Codeberg | `codeberg.org` | yes | by you | ed25519 |
| Self-hosted | the host in `gitAccountsManager.selfHostedServers` | GitHub/GitLab/Gitea: yes | by you | ed25519 |

Accounts are named by their server's web host and login, written `host/login`, for example `gitlab.com/mona`. The
same username on two servers counts as two accounts.

## How it decides the account

- **SSH hosts**: every `Host` in `~/.ssh/config` (and the files its `Include` lines name) whose `HostName` belongs
  to a known server, plus the servers' own host names. Each is tested with `ssh -T`, with no prompts and a
  five-second timeout, to learn the account its key signs in as. Results are remembered. A host whose test fails
  keeps the account it last signed in as, since a key with a passphrase fails until the ssh-agent has it.
- **gh**: the accounts `gh auth status` lists for github.com, and which of them is active.
- **The repo**: the `origin` URL, the repo's `user.name` and `user.email`, and its project account (a
  `.git-account` file, or else a folder rule).

The repo **pushes as** the account of origin's SSH host. For HTTPS remotes it is the user named in the URL, or on
github.com gh's active account. It **should use** the project account when there is one, and otherwise the account
it pushes as. Every setting that disagrees shows up as a warning.

## Adding an account

Run **Add an account…** from the menu, the accounts view or the Command Palette.

1. **Server.** Pick GitHub, GitLab, Bitbucket, Azure DevOps or Codeberg, or **Self-hosted server…**: give its host
   name and what runs on it, and it's saved to `gitAccountsManager.selfHostedServers`.
2. **Account.**
   - *GitHub*: pick an account gh already knows, or sign in a new one. `gh auth login --web` runs in a terminal.
     If the browser is signed in to another account, use a private window.
   - *Others*: type your username. For Azure DevOps, give the account a name (such as `work`), and optionally your
     organization so the right SSH key page opens.
3. **SSH key** (optional, recommended).
   - `ssh-keygen` creates `~/.ssh/<server>_<login>` and asks for a passphrase in the terminal. An empty passphrase
     means anyone who copies the key file can push as you.
   - A `Host <server>-<login>` block (on port 443 where the server offers it) is shown to you, then added to
     `~/.ssh/config` above any `Host *`.
   - **Host key**: if ssh has never connected to the server, GitHub's keys come from its API over HTTPS. For other
     servers, the fingerprints are shown with a link to the ones the server publishes. You decide whether to trust
     them.
   - **Public key**: GitHub's is uploaded by gh, which asks once for the `admin:public_key` permission. For other
     servers, the key is copied to your clipboard and the server's SSH key page opens. Paste it there, then continue.
   - `ssh -T` checks the key, offering `ssh-add` for a key with a passphrase. Existing keys are never replaced.
4. **Commit name and email.** On GitHub they are suggested from your profile, with the private noreply address
   offered first. Elsewhere you type them.
5. **This repo.** If the open repo is on the same server, you can make the new account its project account.

## The status bar

| Looks like | Means |
|---|---|
| Server icon + `octocat` | Everything agrees. Accounts outside github.com show their server, as in `mona · GitLab`. |
| Warning icon + account, amber | Something disagrees. The tooltip lists what. |
| `Set up Git accounts` | No account found yet. |

## The menu

Click the status bar item, or run **Git Accounts Manager: Account actions**.

**This repo**
- **Fix all: use … everywhere**: points origin at the account's SSH host, sets the commit identity and (on GitHub)
  switches gh. If the project account is on a different server than origin, it says so instead.
- **Pushes as …**: choose another account on the same server.
- **Commits as …**: switch to, or edit, the account's name and email. They go in the repo's own
  `git config --local`, never the global config.
- **gh signed in as …**: switch gh to the repo's account (github.com), or pick another one.
- **Project account**: set, open or delete `.git-account`. For a folder rule, opens the setting.

**Accounts on this computer**: Add an account, Clone a repository as, Commit name and email for an account,
Switch gh account.

**SSH**: Test SSH hosts (pick a host in the results to name its account or trust its host key), Open SSH config.

## The sidebar and the accounts views

The extension has its own icon in the activity bar, and a view in Source Control.

**Activity bar → Git Accounts Manager** has two views:

- **This Repo**: the same rows as the menu's "This repo" section (origin, the commit identity, gh and the project
  account), each with its state. When something disagrees, **Fix all** lists the problems underneath. Click a row to
  change it. The title bar has Account actions (the menu) and Refresh.
- **Accounts**: every account, grouped by server.

**Source Control → Git Accounts** shows the same accounts, next to your changes.

The extension's icon goes at the end of the activity bar. Drag it to put it wherever you like, for example right
under Search or Extensions. VS Code remembers where you put it. You can also drag either view into another
sidebar or panel.

In the accounts views, the description shows `this repo` for the open repo's account, the SSH host alias and the
commit email.

| On an account | Does |
|---|---|
| Pin icon (**Use for this repo**) | Makes it the repo's project account and applies it |
| Copy icon (**Copy public key**) | Copies the public key of the account's SSH host |
| Right-click | Clone a repository as, Edit commit name and email, Open SSH key settings, Test this SSH host |

SSH hosts from your config that don't sign in show an error icon (test them to see why). Hosts that sign in to an
account with no name, which happens on Azure DevOps and Bitbucket, show a question mark: click the tag icon to name
the account. The views' title bars have Add an account, Clone, Test SSH hosts and Refresh.

## Project account (`.git-account`)

A JSON file in the repo root:

```json
{
  "account": "mona",
  "host": "gitlab.com",
  "name": "Mona Lisa",
  "email": "mona@example.com"
}
```

| Field | Required | Notes |
|---|---|---|
| `account` | yes | The login, or the name you gave an Azure DevOps or Bitbucket account |
| `host` | no | The server's web host (`github.com`, `gitlab.com`, `bitbucket.org`, `dev.azure.com`, or your own). Defaults to origin's server. |
| `name` | no | Commit name, which takes precedence over the identity saved for the account |
| `email` | no | Commit email, which takes precedence over the identity saved for the account |

The file is added to the repo's `.git/info/exclude`, because accounts are personal. To share it with your team,
remove that line and commit the file. A `.github-account` file from the extension's earlier versions is still read.

## Folder rules

`gitAccountsManager.folderAccounts` gives every repo under a folder an account, for repos without a `.git-account`
file. The longest matching folder wins.

```json
"gitAccountsManager.folderAccounts": {
  "~/work": "gitlab.com/mona",
  "~/personal": "octocat",
  "~/clients/acme": { "account": "acme-mona", "host": "dev.azure.com", "email": "mona@acme.example" }
}
```

A value is a github.com login, `host/login`, or an object like the project file.

## Cloning as an account

**Clone a repository as…** asks for an account (one with an SSH host), then for a clone URL or the repo's path
(`owner/repo`, `group/subgroup/repo`, or `org/project/repo` on Azure DevOps), then for a folder. `git clone` runs
in a terminal, through the account's SSH host, so a passphrase is typed there. The clone gets the account's commit
identity and a `.git-account` file.

## Commands

| Command | ID |
|---|---|
| Account actions | `gitAccountsManager.menu` |
| Add an account… | `gitAccountsManager.addAccount` |
| Set this project's account… | `gitAccountsManager.setProject` |
| Push this repo as… | `gitAccountsManager.pushAs` |
| Clone a repository as… | `gitAccountsManager.cloneAs` |
| Switch gh account… | `gitAccountsManager.switchGh` |
| Test SSH hosts | `gitAccountsManager.testHosts` |
| Refresh | `gitAccountsManager.refresh` |

## Settings

| Setting | Default | Description |
|---|---|---|
| `gitAccountsManager.switchGhForProject` | `true` | In a repo whose account is on github.com, switch gh to it when the window gains focus. |
| `gitAccountsManager.identities` | `{}` | Commit name and email per account, keyed `host/login`. Usually set from the menu. |
| `gitAccountsManager.selfHostedServers` | `{}` | Host name → `github`, `gitlab`, `gitea` or `other`, for example `{"git.example.com": "gitlab"}`. |
| `gitAccountsManager.folderAccounts` | `{}` | Folder → account, as in [Folder rules](#folder-rules). |

All of them are user (application) settings. A repo's own settings can't change them.

## Existing SSH setups

Aliases you already have are found automatically, including those in `Include`d files. For example:

```
Host gitlab-work
  HostName altssh.gitlab.com
  Port 443
  IdentityFile ~/.ssh/gitlab_work
  IdentitiesOnly yes
```

After changing `~/.ssh/config`, run **Test SSH hosts**. The extension also refreshes when `~/.ssh/config` or
`~/.ssh/config.d/` changes.

## Moving from GitHub Accounts

The extension used to be called GitHub Accounts (and briefly Git Account Guard). On first start it copies settings
saved under `githubAccounts.*` or `gitAccountGuard.*` to `gitAccountsManager.*`, unless they are already set there.
Identities keyed by a bare login become `github.com/<login>`. Old `.github-account` files keep working. Uninstall
the old extension so that two status bar items don't show.

## Troubleshooting

| Problem | Fix |
|---|---|
| The extension doesn't appear | It stays off in Restricted Mode. Trust the folder (**Manage Workspace Trust**). It also needs a folder on the local disk. |
| "Couldn't sign in to … through SSH host …" | The key has a passphrase and isn't in the agent (`ssh-add <key>`), the server doesn't have the key, or the host key isn't trusted. Run **Test SSH hosts** and pick the host. |
| "Host key not trusted" | Pick the host in **Test SSH hosts**, compare the fingerprints with the server's published ones, and trust it. |
| A host signs in, but its account has no name | Azure DevOps and Bitbucket don't say who you are. Pick the host in **Test SSH hosts**, or click the tag in the accounts view, and name it. |
| A self-hosted server isn't recognised | Add it to `gitAccountsManager.selfHostedServers`, or use **Add an account → Self-hosted server…**. |
| gh doesn't switch | `GH_TOKEN` is set in VS Code's environment. Unset it and restart VS Code. |
| The connection times out | Port 22 may be blocked. The hosts the extension writes use port 443 where the server offers it. Azure DevOps only offers 22. |
| Commits link to the wrong profile | The commit email must be one of the account's addresses on that server. |
