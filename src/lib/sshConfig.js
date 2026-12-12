'use strict';
// Reading ~/.ssh/config together with the files its Include lines name, as ssh does.

const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../core');
const { SSH_DIR, SSH_CONFIG } = require('../constants');

const MAX_DEPTH = 16; // ssh's own limit on nested Includes

/**
 * ~/.ssh/config with every file its Include lines name spliced in where the Include stands (recursively), which is
 * the order ssh reads them in. Missing files are skipped.
 */
function readConfigText(file = SSH_CONFIG, depth = 0, seen = new Set()) {
  if (depth > MAX_DEPTH || seen.has(file)) return '';
  seen.add(file);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
  return text.split('\n').map(line => {
    const patterns = core.sshIncludes(line);
    if (patterns.length === 0) return line;
    return patterns.flatMap(expand).map(included => readConfigText(included, depth + 1, seen)).join('\n');
  }).join('\n');
}

/** An Include pattern as file paths: ~ is the home folder, relative paths are in ~/.ssh, * and ? match file names. */
function expand(pattern) {
  let full = pattern.replace(/^~(?=$|\/)/, os.homedir());
  if (!path.isAbsolute(full)) full = path.join(SSH_DIR, full);
  const dir = path.dirname(full);
  const base = path.basename(full);
  if (!/[*?]/.test(base)) return [full];
  if (/[*?]/.test(dir)) return []; // wildcards in folder names aren't followed
  const re = new RegExp(`^${base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
  try {
    return fs.readdirSync(dir).filter(name => re.test(name)).sort().map(name => path.join(dir, name));
  } catch {
    return [];
  }
}

/** Every concrete Host alias in the config and its includes, first definition winning, as [{alias, hostName}]. */
function readAliases() {
  const seen = new Set();
  return core.sshHosts(readConfigText()).filter(({ alias }) => {
    const key = alias.toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
}

module.exports = { readConfigText, readAliases };
