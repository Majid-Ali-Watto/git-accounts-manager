'use strict';
// The commit and push guard: a script git's hooks call, which reads what to expect from the repo's own git config, so
// it works in any terminal without VS Code.

const { same } = require('./common');

const SECTION = 'git-accounts-manager';
const MARK = '# git-accounts-manager guard';
const HOOKS = ['pre-commit', 'pre-push'];

/** The line a hook calls the guard with. Shared hooks (husky) may hold it too: it does nothing where there is no guard. */
const hookLine = hook => `g="$(git rev-parse --git-common-dir)/${SECTION}/guard"; [ ! -x "$g" ] || "$g" ${hook} "$@" </dev/null || exit 1 ${MARK}`;

const SCRIPT = `#!/bin/sh
# Written by the Git Accounts Manager extension for VS Code. Stops commits and pushes that don't use the account this
# project is set to. To turn it off, run "Commit and push guard" in VS Code. To skip it once, use --no-verify.
get() { git config --local --get-all "${SECTION}.$1"; }
lower() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }
stop() {
  printf 'Git Accounts Manager: %s\\n' "$1" "This project uses $login on $host. Fix it in VS Code, or skip this check with --no-verify." >&2
  exit 1
}
login=$(get login) && host=$(get host) || exit 0

case "$1" in
pre-commit)
  email=$(get email) || exit 0
  now=$(git var GIT_COMMITTER_IDENT | sed 's/.*<\\(.*\\)>.*/\\1/')
  [ "$(lower "$now")" = "$(lower "$email")" ] || stop "this commit would use $now, not $email."
  ;;
pre-push)
  url=$3; name=$2; [ "$name" != "$url" ] || name='this remote'
  case "$url" in
  http://* | https://*)
    server=\${url#*://}; server=\${server%%/*}
    user=; case "$server" in *@*) user=\${server%@*}; user=\${user%%:*}; server=\${server##*@} ;; esac
    [ "$(lower "\${server%%:*}")" = "$(lower "$host")" ] || exit 0
    if [ -n "$user" ]; then
      get urluser >/dev/null || exit 0
      [ "$(lower "$user")" = "$(lower "$login")" ] || stop "the URL of $name names another user, or a token." # not shown: it may be secret
    elif get gh >/dev/null; then
      active=$(gh config get -h "$host" user 2>/dev/null) || exit 0
      [ -z "$active" ] || [ "$(lower "$active")" = "$(lower "$login")" ] || stop "gh is signed in as $active, and $name pushes with it."
    fi
    ;;
  *)
    case "$url" in
    ssh://*) alias=\${url#ssh://}; alias=\${alias%%/*}; alias=\${alias##*@}; alias=\${alias%%:*} ;;
    /* | ./* | ../* | *://*) exit 0 ;;
    *:*) alias=\${url%%:*}; alias=\${alias##*@} ;;
    *) exit 0 ;;
    esac
    alias=$(lower "$alias")
    get wrongssh | while read -r a who; do [ "$a" != "$alias" ] || { echo "$who"; break; }; done | {
      read -r who && stop "$name pushes through SSH host $alias, which signs in as $who."
      exit 0
    } || exit 1
    if get unknownssh | grep -qxF -- "$alias"; then
      echo "Git Accounts Manager: can't tell which account SSH host $alias signs in as." >&2
    fi
    ;;
  esac
  ;;
esac
exit 0
`;

/** The git config entries (below SECTION) the script needs for an account, as [[name, value]]. */
function guardValues({ want, identity, server, endpoints, usesGh }) {
  const onServer = Object.values(endpoints).filter(e => same(e.server.host, want.host));
  return [
    ['host', want.host],
    ['login', want.login],
    ...(identity?.email ? [['email', identity.email]] : []),
    ...(server?.kind === 'azure' ? [] : [['urluser', 'true']]), // an Azure URL's user is the organization
    ...(usesGh ? [['gh', 'true']] : []),
    ...onServer.filter(e => e.login && !same(e.login, want.login)).map(e => ['wrongssh', `${e.alias.toLowerCase()} ${e.login}`]),
    ...onServer.filter(e => !e.login).map(e => ['unknownssh', e.alias.toLowerCase()]),
  ];
}

const withoutLine = text => text.split('\n').filter(line => !line.endsWith(MARK)).join('\n');

/** A hook file's text (null: no file) with the guard's line after its first; null when the hook isn't a shell script. */
function addHookLine(text, hook) {
  if (text === null || !text.trim()) return `#!/bin/sh\n${hookLine(hook)}\n`;
  const [first, ...lines] = withoutLine(text).split('\n');
  if (!first.startsWith('#!')) return [hookLine(hook), first, ...lines].join('\n');
  return /\b(ba|da|z|k)?sh\b/.test(first) ? [first, hookLine(hook), ...lines].join('\n') : null;
}

/** A hook file's text without the guard's line; null when nothing else is in it. */
function removeHookLine(text) {
  const rest = withoutLine(text);
  return /^(#!.*)?\s*$/.test(rest) ? null : rest;
}

const hasHookLine = text => text.split('\n').some(line => line.endsWith(MARK));

module.exports = { GUARD: { SECTION, HOOKS, SCRIPT }, hookLine, guardValues, addHookLine, removeHookLine, hasHookLine };
