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
| SSH key passphrases | Never seen or asked for. `ssh-keygen`, `ssh-add` and `git clone` ask for them in a terminal. |
| SSH private keys | The extension never reads them. To say whether a key has a passphrase, it runs `ssh-keygen -y` with an empty one and looks only at whether that works; the output (the public key) is dropped. Only `.pub` files are read: to upload through `gh ssh-key add` (GitHub), to copy to the clipboard when you ask, or to notice that a host's key changed. For a key without a `.pub` file, only its size and date are read. |
| gh tokens | Read with `gh auth token --user <login>` while adding a GitHub account or replacing its SSH key only. The token is passed to a gh child process as `GH_TOKEN` (`GH_ENTERPRISE_TOKEN` for GitHub Enterprise), so gh acts as that login without switching accounts. It is never stored, logged or shown. |
| Passwords in git's credential helper | Only when you choose **Ask … which account it uses**, `git credential fill` is run with prompts off. The user name in its answer is kept, and the password is dropped at once: never stored, logged or shown. |
| glab and az sign-ins | Made by `glab auth login` and `az login` in a terminal, which store them in a folder per account (below). The extension never reads them. |
| Tokens in remote URLs | Never shown, logged or saved: the user part of an HTTPS URL is used only when it looks like a login, and hidden otherwise. **Undo** keeps the old URL in memory until its message is closed. |

## Host keys

The extension never turns off host key checking. SSH tests use `BatchMode=yes` with the default
`StrictHostKeyChecking`. When a server's host key is missing from `known_hosts`:

- **github.com**: the keys come from `api.github.com/meta` over HTTPS, through gh.
- **Other servers**: `ssh-keyscan` reads the keys, and their SHA256 fingerprints are shown with a link to the
  fingerprints the server publishes. Nothing is added unless you choose **Trust**.

## Files it writes

| File | When | What |
|---|---|---|
| `~/.ssh/<server>_<login>`, `.pub` (with the date for a replacement) | Add account, Replace an SSH key | Created by `ssh-keygen` (ed25519, or RSA 4096 for Azure DevOps). Existing keys are never overwritten. |
| `~/.ssh/config` | Add account, Remove an account, Replace an SSH key | One `Host <server>-<login>` block, added or removed, or its `IdentityFile` changed, shown to you and confirmed first. Created with mode `600` if missing. |
| `~/.ssh/known_hosts` | Add account, Test SSH hosts | Host keys, as described above |
| a temporary file | Trusting a host key | The scanned host keys, for `ssh-keygen -lf`; deleted right after |
| `<repo>/.git/config` | Menu actions, Clone, Undo | `remote.<name>.url` or `.pushurl`, `user.name`, `user.email`, `user.signingKey`, `gpg.format`, `commit.gpgSign`, and `git-accounts-manager.*` for the guard (local config only) |
| `<repo>/.git/hooks/pre-commit`, `pre-push` | Turning the guard on or off | One line, added or removed. Shared hooks folders, symbolic links and hooks that aren't shell scripts are never changed. |
| `<repo>/.git/git-accounts-manager/guard` | Turning the guard on | The script the hooks call. It reads git config and gh's active login, and sends nothing. |
| `<repo>/.git` objects and the current branch | Fix unpushed commits | New commits with another author, after you confirm. Commits a remote has are refused. |
| your **global git config** | Only after **Use these rules in git itself too…** and confirming the lines | One `includeIf` per folder rule, naming a file below. Turning it off removes them; no other line is changed. |
| `~/.config/git-accounts-manager/folders/` | The same | Each rule's `user.name`, `user.email` and signing settings |
| `~/.config/git-accounts-manager/glab/`, `az/` | Sign in glab or az | A config folder per account, written by glab and az, sign-in included |
| a file you choose | Export accounts | Logins, names, email addresses, server names, folders and owners; no keys, tokens or passwords |
| `<repo>/.git-account` | Set project account, Clone, Undo | `{"account": …, "host": …}`. Never written through a symbolic link. |
| `<repo>/.git/info/exclude` | Set project account, Clone | One line, `/.git-account` |
| VS Code user settings | Saving or removing an identity, a self-hosted server or a folder rule, turning suggestions off, Import | The `gitAccountsManager.*` settings |
| VS Code global state | Testing SSH hosts, asking a credential helper, setting a project's account | SSH host → account map, with a hash of each host's settings and public keys; credential helper → account; owner of repos → account; repos where you dismissed a suggestion |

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
- An imported file is checked entry by entry; bad ones are dropped, and nothing you have is replaced.
- A signing key is only ever taken from your settings, never from a repo's `.git-account`.
- The guard is a safety net against mistakes, not a security boundary: `--no-verify` skips it.
- Text from git, gh and repo files is escaped before it goes into Markdown tooltips. The tooltips aren't trusted,
  so command links never run.
- **Show log** never has program arguments, and credentials in URLs are hidden in it.
- Actions in CI and the tools that publish releases are pinned (by commit, and by `package-lock.json` in
  `.github/publish-tools/` and `e2e/`).
- No npm dependencies, no telemetry, and no network calls except those that `git`, `ssh`, `ssh-keyscan`, `gh`, `glab`
  and `az` make.

## For contributors

- Never commit keys, tokens, `.env` files or real `gh auth status` output. Mask tokens in test fixtures
  (`gho_****`).
- CI runs [gitleaks](https://github.com/gitleaks/gitleaks) on every push and pull request. To scan locally, run
  `gitleaks git .`.
