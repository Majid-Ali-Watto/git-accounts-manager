'use strict';
// Turning the commit and push guard on and off in the open repo.

const vscode = require('vscode');
const path = require('path');
const core = require('../core');
const { GUARD, hookLine } = require('../core/guard');
const { install, uninstall } = require('../lib/hooks');
const { run } = require('../lib/run');
const { writeConfig } = require('./gitConfig');
const { setProject } = require('./project');

const { t } = core;
const KEY = `${GUARD.SECTION}.guard`;

async function toggleGuard(accounts) {
  const { guard, root } = accounts.repo;
  const name = path.basename(root);
  if (guard === undefined) return turnOn(accounts);
  const again = t('Put it back');
  const off = t('Turn off');
  const answer = guard
    ? await vscode.window.showInformationMessage(t('Turn off the commit and push guard in {0}?', name), { modal: true }, off)
    : await vscode.window.showWarningMessage(t('The guard is on in {0}, but its hooks are gone.', name), { modal: true }, again, off);
  if (answer === again) return turnOn(accounts);
  if (answer !== off) return undefined;
  await uninstall(root);
  await run('git', ['config', '--local', '--remove-section', GUARD.SECTION], root);
  await accounts.refresh();
  return void vscode.window.showInformationMessage(t('The guard is off in {0}', name));
}

async function turnOn(accounts) {
  const { root } = accounts.repo;
  const name = path.basename(root);
  if (!accounts.repo.project?.account) { // without one, the guard would only confirm whatever the remote is set to
    const pin = t('Choose its account');
    const answer = await vscode.window.showInformationMessage(t('The guard checks commits and pushes against the project\'s account, and {0} has none yet.', name),
      { modal: true }, pin);
    if (answer !== pin) return;
    await setProject(accounts);
    if (accounts.repo?.root !== root || !accounts.repo.project?.account) return;
  }
  const { shared, hooks } = await install(root);
  if (!(await writeConfig(root, [[KEY, 'true']]))) return;
  await accounts.refresh();
  if (shared) return void (await explainShared(root, hooks));
  vscode.window.showInformationMessage(t('The guard is on in {0}: commits and pushes that don\'t use {1} are stopped, in any terminal.', name,
    accounts.label(accounts.state.want)));
}

/** Hooks outside .git belong to the team or to every repo, so the lines are only shown. */
async function explainShared(root, hooks) {
  const copy = t('Copy the lines');
  const dir = path.basename(hooks) === '_' ? path.dirname(hooks) : hooks;
  const lines = GUARD.HOOKS.map(hook => `# ${path.join(path.relative(root, dir), hook)}\n${hookLine(hook)}`).join('\n\n');
  const answer = await vscode.window.showWarningMessage(t('One step is left: this repo\'s hooks are in {0}', dir), {
    modal: true,
    detail: `${t('Add each line to the hook it names. It does nothing on computers without the guard, so it is safe to commit.')}\n\n${lines}`,
  }, copy);
  if (answer === copy) await vscode.env.clipboard.writeText(lines);
}

module.exports = { toggleGuard };
