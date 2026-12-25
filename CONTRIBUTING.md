# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Project layout

```
.
├── src/
│   ├── extension.js        # entry point: views, events and file watchers
│   ├── commands.js         # the commands
│   ├── accounts.js         # Accounts: state (SSH endpoints, gh, open repo), refresh, forRepo()
│   ├── memory.js           # what Accounts remembers between sessions
│   ├── repo.js             # reading a repo: remotes, identity, signing, unpushed commits, project account
│   ├── hostTests.js        # testing SSH hosts
│   ├── followProject.js    # gh, glab and az follow the open repo
│   ├── guardSync.js        # the guard's values in a repo's git config
│   ├── includesSync.js     # folder rules in the global git config
│   ├── log.js              # the output channel
│   ├── constants.js        # paths (~/.ssh/...), settings section
│   ├── core/               # pure logic: no VS Code, no processes; fully unit-tested
│   │   ├── index.js        #   re-exports every core module
│   │   ├── common.js       #   same(), isLogin(), isEmail(), isHost(), hasControl()
│   │   ├── providers.js    #   servers (GitHub, GitLab, Bitbucket, Azure, Gitea, self-hosted), greetings, account keys
│   │   ├── ssh.js          #   ssh config hosts and Includes, `ssh -G`, host blocks
│   │   ├── remote.js       #   remote URLs, repo slugs (Azure's v3 paths), SSH URLs
│   │   ├── gh.js           #   `gh auth status` output
│   │   ├── project.js      #   .git-account and folder rules
│   │   ├── identity.js     #   commit identities per account
│   │   ├── config.js       #   git config output, credential helpers
│   │   ├── signing.js      #   signing keys
│   │   ├── commits.js      #   commits by another account, rewriting one
│   │   ├── guard.js        #   the guard's script, hook lines and values
│   │   ├── suggest.js      #   the account an owner's repos use
│   │   ├── transfer.js     #   export files
│   │   ├── l10n.js         #   t(): text in the user's language
│   │   └── judge.js        #   what a repo pushes as vs. what it should use
│   ├── lib/                # running programs and reading files (no VS Code)
│   │   ├── run.js          #   execFile wrapper: no shell, timeout, never rejects
│   │   ├── gh.js           #   gh commands
│   │   ├── ssh.js          #   ssh -T, ssh -G, public keys, ssh-keyscan, known_hosts
│   │   ├── sshConfig.js    #   ~/.ssh/config with Includes spliced in
│   │   ├── hooks.js        #   installing the guard
│   │   ├── history.js      #   rewriting unpushed commits
│   │   ├── includes.js     #   includeIf lines (the only writer of global git config)
│   │   ├── findRepos.js    #   repos in a folder
│   │   ├── cliProfiles.js  #   glab's and az's config folder per account
│   │   ├── projectFile.js  #   reading and writing .git-account
│   │   └── coalesce.js     #   merging overlapping runs
│   ├── ui/
│   │   ├── statusBar.js    #   status bar item and Markdown tooltip, md()
│   │   ├── menu.js         #   the account menu (quick pick)
│   │   ├── menuRepo.js     #   the menu's "This repo" rows
│   │   ├── accountsView.js #   the Accounts tree (sidebar and Source Control)
│   │   ├── repoView.js     #   the This Repo tree (sidebar)
│   │   ├── reposView.js    #   the Workspace Repos tree, fixing all of them
│   │   └── terminal.js     #   running interactive programs in a terminal
│   ├── actions/            # what menu rows, view items and commands do
│   │   ├── identity.js     #   commit name and email
│   │   ├── ghAccount.js    #   switching gh
│   │   ├── remote.js       #   pointing a remote at an SSH alias
│   │   ├── apply.js        #   "use this account everywhere"
│   │   ├── undo.js         #   putting a repo back
│   │   ├── project.js      #   .git-account
│   │   ├── clone.js        #   clone as an account
│   │   ├── sshHosts.js     #   testing and naming hosts, opening the ssh config
│   │   ├── sshKeys.js      #   making and copying a key, opening a server's key page
│   │   ├── uploadKey.js    #   a public key to the server, through gh or by hand
│   │   ├── keyCare.js      #   passphrase, replacing a key
│   │   ├── hostKeys.js     #   trusting a server's host key
│   │   └── …               #   guard, commits, signing, folderRules, suggest, httpsAccount, cliSignIn, transfer, removeAccount
│   └── setup/              # "Add an account" walkthrough
│       ├── index.js        #   addAccount(): GitHub and other-server flows
│       ├── steps.js        #   step titles
│       ├── server.js       #   step 1: which server (self-hosted saved to settings)
│       ├── signIn.js       #   step 1: gh sign-in (github.com, GitHub Enterprise)
│       ├── login.js        #   step 1: username (other servers)
│       ├── sshKey.js       #   step 2: key, host alias, host key, test
│       └── identity.js     #   step 3: commit name and email
├── test/
│   ├── core/               # node:test suites, one per core module, plus fixtures.js
│   ├── lib/                # tests that use a temporary home folder and real git
│   ├── accounts.test.js, features.test.js   # state and actions on real repos, with vscodeStub.js
│   └── l10n.test.js        # every text is translated
├── e2e/                    # the extension in a real VS Code (its own package.json)
├── l10n/, package.nls*.json   # translations: of the code's texts, and of package.json's
├── scripts/
│   ├── package.sh          # builds the .vsix with zip (no vsce needed)
│   └── vsix-manifest.js    # writes the .vsix manifests and the Marketplace README (links made absolute)
├── media/                  # icon.png (Marketplace), icon.svg (its source), activitybar.svg, walkthrough/
├── images/                 # README screenshots and logo-128.png, the publisher logo (not packaged)
├── docs/GUIDE.md           # user guide
├── .github/workflows/      # CI: tests, packaging, secret scan
└── .vscode/launch.json     # F5 runs the extension in a development host
```

## Development

Requirements: Node.js 20 or later, VS Code 1.90 or later, `git`, `ssh`, `gh`, and `zip` for packaging. The
extension has no npm dependencies; only `e2e/` does.

```sh
npm test              # unit tests (Node's built-in test runner)
npm run package       # build git-accounts-manager-<version>.vsix

npm ci --prefix e2e   # once, for the tests in a real VS Code (Node.js 24.5 or later)
npm test --prefix e2e # downloads VS Code; HEADLESS=1 opens no window, VSCODE_PATH uses a copy you have
```

CI runs both on Linux, Windows and macOS.

To try changes, open the folder in VS Code and press **F5** (**Run Extension**). A second window starts with the
extension loaded from source. Run **Developer: Reload Window** in that window after you edit.

## Guidelines

- **Keep logic testable.** Anything that parses text or decides something belongs in `src/core/` as a pure
  function, with a test in `test/core/<module>.test.js`. Code outside `core/` should only call VS Code and run
  programs.
- **Where things go.** A new menu row: its action in `src/actions/`, its row in `src/ui/menu.js`. A new command: its
  action, then register it in `src/commands.js` and `package.json` (its title in `package.nls*.json`). A new gh call: a
  function in `src/lib/gh.js`.
- **Pass state, don't import it.** Actions and setup steps take the `Accounts` instance as their first argument.
- **A new server.** Add it to `SERVERS` (and its kind to `KINDS` if new) in `src/core/providers.js`, with its SSH
  host names, its `ssh -T` greeting, its key page and its published host key fingerprints, then add tests in
  `test/core/providers.test.js` and a row to the table in `docs/GUIDE.md`.
- **Accounts are `{host, login}`.** Compare them with `core.sameAccount()`. Settings keys are `host/login`
  (`core.accountKey()`).
- **No shell.** Run programs with `run()` from `src/lib/run.js`, passing arguments as an array.
- **Text goes through `t()`.** `t('Clone as {0}', login)` with a plain string, never a template: the English text is the
  key in `l10n/bundle.l10n.<language>.json`, and `npm test` fails when one is missing. A new language needs that file and
  `package.nls.<language>.json`.
- **Secrets stay in terminals.** Passphrases and sign-ins happen in a VS Code terminal run by gh, ssh-keygen or
  ssh-add. Never prompt for them in an input box. See [SECURITY.md](SECURITY.md).
- **Ask before writing outside the repo.** Show changes to `~/.ssh/config` and the like before making them, and
  never overwrite keys.
- **No dependencies** unless there is a strong reason. The extension ships as plain JavaScript.
- Style: 2-space indent, single quotes, semicolons, `'use strict'`, lines up to about 120 characters. Comments
  explain *why*.

## Pull requests

1. Branch from `main`.
2. Add or update tests, and run `npm test`.
3. Update [docs/GUIDE.md](docs/GUIDE.md) for any user-visible change, and add a line under **Unreleased** in
   [CHANGELOG.md](CHANGELOG.md).
4. Keep commits focused, with messages that say what changed and why.

## Screenshots and icons

- `media/icon.png` is rendered from `media/icon.svg` (256×256). The activity bar icon `media/activitybar.svg` is a
  single-colour 24×24 outline that VS Code tints to match the theme.
- README screenshots live in `images/`. Take them with demo accounts (never real ones), a dark theme and a window
  around 1600×1000.

## Releasing

1. Bump `version` in `package.json` and move the **Unreleased** changelog entries under the new version.
2. Run `npm test && npm run package`.
3. Push `main` (with `images/`: the README's relative links and images are rewritten to the GitHub repo when
   packaging), then publish a GitHub release tagged `vX.Y.Z`.
4. The release runs `.github/workflows/publish.yml`. It checks that the tag matches `package.json`, tests, packages,
   attaches the `.vsix` to the release and publishes it to the Visual Studio Marketplace and Open VSX with trusted
   publishing (OIDC, no token). Each registry has a trusted publisher entry naming owner `Majid-Ali-Watto`, repo
   `git-accounts-manager` and workflow `publish.yml`: the Marketplace on publisher `majid-ali-watto`'s Trusted
   Publishing tab, Open VSX under Settings → Trusted Publishers for namespace `majid-ali-watto`. A failed run can be
   re-run: a version that is already published is skipped. The publishing tools (`vsce`, `ovsx`) are pinned in
   `.github/publish-tools/`: to update them, edit its `package.json` and run `npm install --package-lock-only` there.
