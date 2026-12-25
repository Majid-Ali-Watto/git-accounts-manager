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
- [The commit and push guard](#the-commit-and-push-guard)
- [Fixing commits by another account](#fixing-commits-by-another-account)
- [Signing commits](#signing-commits)
- [Several repos at once](#several-repos-at-once)
- [Cloning as an account](#cloning-as-an-account)
- [SSH key care](#ssh-key-care)
- [glab and az](#glab-and-az)
- [Moving accounts to another computer](#moving-accounts-to-another-computer)
- [Removing an account](#removing-an-account)
- [Commands](#commands)
- [Settings](#settings)
- [Existing SSH setups](#existing-ssh-setups)
- [Troubleshooting](#troubleshooting)

## Supported servers

| Server | SSH hosts it recognises | Learns the login over SSH | Key added | Key type |
|---|---|---|---|---|
| GitHub | `github.com`, `ssh.github.com` (443) | yes | automatically, through gh | ed25519 |
| GitLab | `gitlab.com`, `altssh.gitlab.com` (443) | yes | by you, on the page it opens | ed25519 |
| Bitbucket | `bitbucket.org`, `altssh.bitbucket.org` (443) | no (you name it) | by you | ed25519 |
| Azure DevOps | `ssh.dev.azure.com`, `vs-ssh.visualstudio.com` | no (you name it) | by you | RSA 4096 (Azure needs RSA) |
| Codeberg | `codeberg.org` | yes | by you | ed25519 |
| Self-hosted | the host in `gitAccountsManager.selfHostedServers`, and GitHub Enterprise servers gh is signed in to | GitHub/GitLab/Gitea: yes | GitHub Enterprise: through gh when it is signed in there; others: by you | ed25519 |

Accounts are named by their server's web host and login, written `host/login`, for example `gitlab.com/mona`. The
same username on two servers counts as two accounts.

## How it decides the account

- **SSH hosts**: every `Host`, `Match host` and `Match originalhost` name in `~/.ssh/config` (and the files its
  `Include` lines name) whose `HostName` belongs to a known server, plus the servers' own host names. Each is tested with `ssh -T`, with no prompts and a
  five-second timeout, to learn the account its key signs in as. Results are remembered, and a host is tested again
  when its key or settings change. A host whose test fails keeps the account it last signed in as, marked "last test
  failed", since a key with a passphrase fails until the ssh-agent has it. If its key changed too, the account is dropped.
- **gh**: the accounts `gh auth status` lists for github.com and GitHub Enterprise servers, and which of them is active
  on each.
- **The repo**: the active file's repo, or the open folder's. The URL of the remote git pushes to (`origin`, unless
  `branch.<name>.pushRemote`, `remote.pushDefault` or the branch's remote names another; its push URL, when it has one of
  its own), its other remotes, the commit name, email and signing key git uses there, commits that aren't pushed yet, and
  its project account (a `.git-account` file, or else a folder rule).

The repo **pushes as** the account of that remote's SSH host. For HTTPS remotes it is the user named in the URL, or the one
git's credential configuration names, or gh's active account when gh is the credential helper. Another helper (a keychain,
Git Credential Manager) isn't asked by itself, since it may want you to unlock it: click **Ask … which account it uses**
once and the answer is remembered. A token in the URL is never shown, and its account counts as unknown.

It **should use** the project account when there is one, and otherwise the account it pushes as. Every setting that
disagrees shows up as a warning. In a repo with a project account, so does any other remote on the same server that pushes
as someone else.

## Adding an account

Run **Add an account…** from the menu, the accounts view or the Command Palette.

1. **Server.** Pick GitHub, GitLab, Bitbucket, Azure DevOps or Codeberg, or **Self-hosted server…**: give its host
   name and what runs on it, and it's saved to `gitAccountsManager.selfHostedServers`. GitHub Enterprise goes through gh
   like github.com, when gh is installed.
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
| Spinner + `Git accounts` | Still asking gh for its accounts. |

## The menu

Click the status bar item, or run **Git Accounts Manager: Account actions**.

**This repo**
- **Fix all: use … everywhere**: points the repo's remotes on the account's server at its SSH host, sets the commit
  identity and signing key, and (on GitHub) switches gh. If the project account is on a different server, it says so
  instead. The message that follows lists what changed and what is still to do, with **Undo** to put it all back. When a
  remote has a push URL of its own, only that one is changed.
- **Pushes as …**: choose another account on the same server.
- **Commits as …**: switch to, or edit, the account's name and email. They go in the repo's own
  `git config --local`, never the global config.
- **Unpushed commits**: shown when some use another account's email. See
  [Fixing commits by another account](#fixing-commits-by-another-account).
- **Signs commits with …**: choose the account's [signing key](#signing-commits).
- **gh signed in as …**: switch gh to the repo's account (GitHub), or pick another one.
- **Project account**: set, open or delete `.git-account`. For a folder rule, opens the setting. When the repo has none and
  you chose an account for another repo of the same owner, that account is offered here, and once in a message.
- **Commit and push guard**: turn [the guard](#the-commit-and-push-guard) on or off.

**Accounts on this computer**: Add an account, Clone a repository as, Commit name and email for an account,

Sign commits as an account, Folder rules, Switch gh account, Remove an account.

**SSH**: Test SSH hosts (pick a host in the results to name its account, trust its host key or fix a failed test), SSH key
of an account, Open SSH config.

## The sidebar and the accounts views

The extension has its own icon in the activity bar, and a view in Source Control.

**Activity bar → Git Accounts Manager** has three views:

- **This Repo**: the same rows as the menu's "This repo" section (the remotes, commits, signing, gh, the project account
  and the guard), each with its state. When something disagrees, **Fix all** lists the problems underneath. Click a row
  to change it. The title bar has Account actions (the menu) and Refresh.
- **Accounts**: every account, grouped by server.
- **Workspace Repos**: every repo in the open folders and its state; see [Several repos at once](#several-repos-at-once).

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
| Right-click | Clone a repository as, Edit commit name and email, Sign commits as an account, Open SSH key settings, Test this SSH host, SSH key of an account, Sign in glab or az, Remove an account |

SSH hosts from your config that don't sign in show an error icon (test them to see why). Hosts that sign in to an
account with no name, which happens on Azure DevOps and Bitbucket, show a question mark: click the tag icon to name the
account. The views' title bars have Add an account, Clone, Test SSH hosts and Refresh, and under **…** Folder rules,
Export and Import accounts, and Get started.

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
remove that line and commit the file.

## Folder rules

**Folder rules…** gives every repo under a folder an account, for repos without a `.git-account` file. The longest matching
folder wins. The rules are in `gitAccountsManager.folderAccounts`:

```json
"gitAccountsManager.folderAccounts": {
  "~/work": "gitlab.com/mona",
  "~/personal": "octocat",
  "~/clients/acme": { "account": "acme-mona", "host": "dev.azure.com", "email": "mona@acme.example" }
}
```

A value is a github.com login, `host/login`, or an object like the project file.

**Use these rules in git itself too…** makes them work outside VS Code, before a repo is ever opened here. After showing you
the lines, it adds one `includeIf` per rule to your **global** git config. Each names a small file in
`~/.config/git-accounts-manager/folders/` with the account's commit name, email and signing key. The files and lines follow
your rules. Turning it off removes them, and nothing else in your global config is ever changed.

## The commit and push guard

**Commit and push guard…** makes git itself refuse a commit with the wrong email, or a push as the wrong account, in any
terminal and with VS Code closed. It is off until you turn it on, per repo, and the repo needs a project account.

- It adds one line to the repo's `pre-commit` and `pre-push` hooks, after their first line; hooks you have keep running.
  The line calls a script in `.git/git-accounts-manager/`, which reads what to expect from the repo's own git config.
- Committing compares the committer's email with the account's. Pushing compares the SSH host, the user in an HTTPS URL, or
  gh's active account when gh is the credential helper. A push to another server is let through, and an SSH host whose
  account isn't known only gets a note.
- `git commit --no-verify` and `git push --no-verify` skip it once.
- When the hooks are shared (husky, or `core.hooksPath`), they aren't changed: the lines are copied for you to add. They do
  nothing on computers without the guard, so they are safe to commit. A hook that isn't a shell script, or is a symbolic
  link, is left alone too.
- When the hooks disappear (a tool rewrote them), the repo shows a warning, and **Fix all** puts them back.

It is a safety net against mistakes, not a security boundary: anyone who can commit in the repo can skip it.

## Fixing commits by another account

When commits that aren't pushed yet use the email of another of your accounts, the menu and This Repo say so. **Fix unpushed
commits by another account…** lists them, and changes the author and committer of the ones you pick.

- Only commits on the current branch that no remote has are listed, and commits by other people never are.
- Those commits and the ones after them get new ids and lose their signatures. Files, messages, dates and merges stay, and
  your working tree and index aren't touched. Other branches and tags keep the old commits.
- **Undo** in the message puts the branch back. Later, the old commits are still in `git reflog`.

## Signing commits

**Sign commits as an account…** saves a signing key per account: its SSH key, another SSH public key, or a GPG key from
`gpg --list-secret-keys`. Repos that switch to the account get `user.signingKey`, `gpg.format` and `commit.gpgSign` in their
own git config. When a repo switches to an account without a key, and it was signing with another account's key, signing is
turned off there. Signing you set up yourself with other keys is left alone.

The server shows commits as verified only when it knows the key: the message at the end copies an SSH key and opens the
page. On GitHub, add it with the type **Signing Key**, even when it is there for pushing. SSH signing needs git 2.34.

## Several repos at once

The **Workspace Repos** view lists every git repo in the open folders (up to four folders deep, without `node_modules` and
the like), with its account and what is wrong. The check marks on a repo fix it; the ones in the title bar fix all of them,
after showing the list, with one **Undo**. gh isn't switched there: it has one active account, which follows the open repo.

## Cloning as an account

**Clone a repository as…** asks for an account (one with an SSH host), then for a clone URL or the repo's path
(`owner/repo`, `group/subgroup/repo`, or `org/project/repo` on Azure DevOps), then for a folder. `git clone` runs
in a terminal, through the account's SSH host, so a passphrase is typed there. The clone gets the account's commit
identity and a `.git-account` file.

## SSH key care

Hovering an account shows its key's type, age and whether it has a passphrase. **SSH key of an account…** can:

- **Set or change the passphrase**, with `ssh-keygen -p` in a terminal, then add the key to the ssh-agent.
- **Replace it with a new key**: makes a new key, adds it to the account (through gh on GitHub), switches the SSH host to it
  and tests it. If it doesn't sign in, the host goes back to the old key. The old key file stays, and the message at the end
  opens the page to delete it from the server. Only hosts that **Add an account** wrote can be switched.

## glab and az

GitLab's `glab` and Azure's `az` remember one sign-in each. **Sign in glab or az for an account…** (also in the accounts
view) signs in to a config folder of the account's own, in `~/.config/git-accounts-manager/`. New terminals in repos
that use the account get `GLAB_CONFIG_DIR` or `AZURE_CONFIG_DIR`, so the tool is signed in as it. Terminals outside VS
Code, and accounts without such a sign-in, use the tool's normal one.

## Moving accounts to another computer

**Export accounts…** writes the accounts, identities, self-hosted servers, folder rules and the accounts chosen per
owner to a JSON file: names and email addresses, but no keys, tokens or passwords. **Import accounts…** adds what isn't
there yet and never changes what is. Then it lists the accounts that still need **Add an account**.

## Removing an account

**Remove an account…** lets you choose what goes: the saved commit name and email, the SSH host (only a block that
**Add an account** wrote in `~/.ssh/config`, shown to you first) and gh's sign-in. Key files in `~/.ssh` stay, and so
does the key on the server: the message at the end opens the page to delete it there. A repo's `.git-account` stays too.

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
| Remove an account… | `gitAccountsManager.removeAccount` |
| Fix this repo | `gitAccountsManager.fixRepo` |
| Fix every repo in the workspace… | `gitAccountsManager.fixAllRepos` |
| Commit and push guard… | `gitAccountsManager.guard` |
| Fix unpushed commits by another account… | `gitAccountsManager.fixCommits` |
| Sign commits as an account… | `gitAccountsManager.setSigning` |
| Folder rules… | `gitAccountsManager.folderRules` |
| SSH key of an account… | `gitAccountsManager.manageKey` |
| Sign in glab or az for an account… | `gitAccountsManager.signInCli` |
| Export accounts… | `gitAccountsManager.exportAccounts` |
| Import accounts… | `gitAccountsManager.importAccounts` |
| Get started | `gitAccountsManager.walkthrough` |
| Refresh | `gitAccountsManager.refresh` |
| Show log | `gitAccountsManager.showLog` |

## Settings

| Setting | Default | Description |
|---|---|---|
| `gitAccountsManager.switchGhForProject` | `true` | In a repo whose account is on GitHub, switch gh to it when the window gains focus. |
| `gitAccountsManager.identities` | `{}` | Commit name, email and `signingKey` (a `.pub` file or a GPG key id) per account, keyed `host/login`. Usually set from the menu. |
| `gitAccountsManager.selfHostedServers` | `{}` | Host name → `github`, `gitlab`, `gitea` or `other`, for example `{"git.example.com": "gitlab"}`. |
| `gitAccountsManager.folderAccounts` | `{}` | Folder → account, as in [Folder rules](#folder-rules). |
| `gitAccountsManager.suggestAccounts` | `true` | Offer the account an owner's other repos use, when a repo without a project account pushes as another one. |

All of them are user (application) settings. A repo's own settings can't change them.

The extension follows VS Code's display language: English, Spanish and Simplified Chinese.

## Existing SSH setups

Aliases you already have are found automatically, including those in `Include`d files. For example:

```
Host gitlab-work
  HostName altssh.gitlab.com
  Port 443
  IdentityFile ~/.ssh/gitlab_work
  IdentitiesOnly yes
```

After adding hosts to `~/.ssh/config`, run **Test SSH hosts**. Hosts tested before are tested again by themselves when
`~/.ssh/config`, `~/.ssh/config.d/` or a public key in `~/.ssh` changes.

## Troubleshooting

| Problem | Fix |
|---|---|
| The extension doesn't appear | It stays off in Restricted Mode. Trust the folder (**Manage Workspace Trust**). It also needs a folder on the local disk. |
| "Couldn't sign in to … through SSH host …" | The key has a passphrase and isn't in the agent (`ssh-add <key>`), the server doesn't have the key, or the host key isn't trusted. Run **Test SSH hosts** and pick the host. |
| "Host key not trusted" | Pick the host in **Test SSH hosts**, compare the fingerprints with the server's published ones, and trust it. |
| A host signs in, but its account has no name | Azure DevOps and Bitbucket don't say who you are. Pick the host in **Test SSH hosts**, or click the tag in the accounts view, and name it. |
| A self-hosted server isn't recognised | Add it to `gitAccountsManager.selfHostedServers`, or use **Add an account → Self-hosted server…**. |
| "HTTPS (…)" with an unknown account | git's credential helper decides. Click **Ask … which account it uses**, or set the project's account to push over SSH. |
| A commit or push is refused | That is [the guard](#the-commit-and-push-guard): its message says what is wrong. **Fix this repo**, or `--no-verify` once. |
| gh doesn't switch | `GH_TOKEN` (or `GH_ENTERPRISE_TOKEN`) is set in VS Code's environment. Unset it and restart VS Code. |
| The connection times out | Port 22 may be blocked. The hosts the extension writes use port 443 where the server offers it. Azure DevOps only offers 22. |
| Something else fails | Run **Show log**. For every failed program, set the channel's level to Debug (**Developer: Set Log Level…**). |
| Commits link to the wrong profile | The commit email must be one of the account's addresses on that server. |
