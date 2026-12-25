'use strict';
// Shapes shared by the core modules: logins, emails, host names and case-insensitive comparison.

const LOGIN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;
const HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

/** Case-insensitive equality of two logins, emails or hosts; false when either is missing. */
const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

/**
 * Whether text is shaped like an account name on a git host (GitHub, GitLab, Bitbucket, Gitea logins, or a label
 * the user gives an Azure DevOps account): it becomes part of file names, an ssh config block and git config.
 */
const isLogin = text => typeof text === 'string' && LOGIN_RE.test(text) && !text.includes('..');

/** Whether text is shaped like an email address (no spaces, one @). */
const isEmail = text => typeof text === 'string' && EMAIL_RE.test(text);

/** Whether text is a DNS host name with at least one dot, such as git.example.com. */
const isHost = text => typeof text === 'string' && HOST_RE.test(text);

/** Whether text has a control character (a newline, for instance), which git config and ssh config can't take. */
const hasControl = text => /[\u0000-\u001f\u007f]/.test(text);

/** A path from VS Code, which writes Windows drive letters in lower case, the way git writes it: C:\ instead of c:\. */
const diskPath = file => file.replace(/^[a-z]:(?=[\\/])/, drive => drive.toUpperCase());

module.exports = { same, isLogin, isEmail, isHost, hasControl, diskPath };
