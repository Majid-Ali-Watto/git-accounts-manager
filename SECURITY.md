# Security

This extension works with SSH keys, host keys, gh sign-ins and git config, so this page lists exactly what it
touches.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/Majid-Ali-Watto/git-accounts-manager/security/advisories/new)
(the repo's **Security** tab, then **Report a vulnerability**). Include the steps to reproduce it and the versions
of the extension, VS Code, gh and your operating system. You should get a reply within a week.

Only the latest release receives fixes.

## What the extension does with secrets

| Secret | Handling |
|---|---|
| Passwords, 2FA, device codes | Never seen. `gh auth login` asks for them in a terminal and in the browser. Other servers' keys are added by you, in your browser. |
| SSH key passphrases | Never seen. `ssh-keygen`, `ssh-add` and `git clone` ask for them in a terminal. |
| SSH private keys | Never read. Only `.pub` files are read: to upload through `gh ssh-key add` (github.com), or to copy to the clipboard when you ask (other servers, or **Copy public key**). |
| gh tokens | Read with `gh auth token --user <login>` while adding a github.com account only. The token is passed to a gh child process as `GH_TOKEN`, so gh acts as that login without switching accounts. It is never stored, logged or shown. |

## Host keys

The extension never turns off host key checking. SSH tests use `BatchMode=yes` with the default
`StrictHostKeyChecking`. When a server's host key is missing from `known_hosts`:

- **github.com**: the keys come from `api.github.com/meta` over HTTPS, through gh.
- **Other servers**: `ssh-keyscan` reads the keys, and their SHA256 fingerprints are shown with a link to the
  fingerprints the server publishes. Nothing is added unless you choose **Trust**.

## Files it writes

| File | When | What |
|---|---|---|
| `~/.ssh/<server>_<login>`, `.pub` | Add account | Created by `ssh-keygen` (ed25519, or RSA 4096 for Azure DevOps). Existing keys are never overwritten. |
| `~/.ssh/config` | Add account | One `Host <server>-<login>` block, shown to you and confirmed first. Created with mode `600` if missing. |
| `~/.ssh/known_hosts` | Add account, Test SSH hosts | Host keys, as described above |
| a temporary file | Trusting a host key | The scanned host keys, for `ssh-keygen -lf`; deleted right after |
| `<repo>/.git/config` | Menu actions, Clone | `remote.origin.url`, `user.name` and `user.email` (local config only) |
| `<repo>/.git-account` | Set project account, Clone | `{"account": …, "host": …}` |
| `<repo>/.git/info/exclude` | Set project account, Clone | One line, `/.git-account` |
| VS Code user settings | Saving an identity or a self-hosted server | `gitAccountsManager.identities`, `gitAccountsManager.selfHostedServers` |
| VS Code global state | Testing SSH hosts | SSH host → account map |

## Safeguards

- Programs run through `execFile` without a shell, so values are never interpreted by a shell. Network commands
  use `GIT_TERMINAL_PROMPT=0`, and every command has a timeout.
- **Workspace Trust**: the extension doesn't run in Restricted Mode, because it runs git in the open folder and
  reads its `.git-account` file. Its settings are application-scoped, so a repo's `.vscode/settings.json` can't set
  them.
- Logins are checked (letters, digits, `.`, `_`, `-`, no `..`) before they name a key file, an ssh config block or
  git config. Host names are checked as DNS names.
- `.git-account` and folder rules are validated: the login and host shape, an email shape, and no control
  characters in `name`.
- Text from git, gh and repo files is escaped before it goes into Markdown tooltips. The tooltips aren't trusted,
  so command links never run.
- No npm dependencies, no telemetry, and no network calls except those that `git`, `ssh`, `ssh-keyscan` and `gh`
  make.

## For contributors

- Never commit keys, tokens, `.env` files or real `gh auth status` output. Mask tokens in test fixtures
  (`gho_****`).
- CI runs [gitleaks](https://github.com/gitleaks/gitleaks) on every push and pull request. To scan locally, run
  `gitleaks git .`.
