'use strict';
// A stand-in for the vscode module, with what the state, the actions and the "This Repo" view use. Messages are
// recorded in `messages`; `answer` picks the button a message or picker returns.

const Module = require('module');
const path = require('path');

const messages = [];
const settings = {};
const stub = { answer: () => undefined, input: () => undefined, open: () => undefined, terminal: () => 0, pick: () => undefined, opened: [] };
const terminalClosed = new Set();
class EventEmitter {
  constructor() {
    this.listeners = new Set();
    this.event = f => (this.listeners.add(f), { dispose: () => this.listeners.delete(f) });
  }
  fire(value) { this.listeners.forEach(f => f(value)); }
}
class Item { constructor(label) { this.label = label; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const message = kind => async (text, ...rest) => {
  messages.push(`${kind}: ${text}`);
  return stub.answer(text, rest);
};
const channel = { debug() {}, warn() {}, error(e) { messages.push(`log: ${e.message ?? e}`); }, show() {} };
const folders = [];
const vscode = {
  EventEmitter, ThemeIcon, ThemeColor: ThemeIcon, TreeItem: Item,
  QuickPickItemKind: { Separator: -1 }, ProgressLocation: { Notification: 15 },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, StatusBarAlignment: { Left: 1 }, ConfigurationTarget: { Global: 1 },
  MarkdownString: class { constructor() { this.value = ''; } appendMarkdown(text) { this.value += text; } },
  Uri: { file: fsPath => ({ scheme: 'file', fsPath }), parse: text => ({ text }) },
  env: { clipboard: { writeText: async text => { stub.clipboard = text; } }, openExternal: async uri => stub.opened.push(uri.text) },
  commands: { executeCommand: async () => undefined },
  window: {
    state: { focused: true }, activeTextEditor: undefined,
    createStatusBarItem: () => ({ shown: false, show() { this.shown = true; } }), createOutputChannel: () => channel,
    showInformationMessage: message('info'), showWarningMessage: message('warn'), showErrorMessage: message('error'),
    showQuickPick: async (items, options) => stub.answer(options?.title ?? options?.placeHolder, items), setStatusBarMessage() {},
    showInputBox: async options => stub.input(options.title), showOpenDialog: async () => stub.open()?.map(vscode.Uri.file),
    showSaveDialog: async () => stub.open()?.map(vscode.Uri.file)[0],
    withProgress: (options, run) => run(),
    createQuickPick: () => { // stub.pick chooses a row from the menu; undefined closes it
      let accept;
      let hide;
      const picker = { items: [], selectedItems: [], onDidAccept: f => { accept = f; }, onDidTriggerItemButton() {}, onDidHide: f => { hide = f; }, dispose() {},
        show() {
          const row = stub.pick(picker);
          if (row) picker.selectedItems = [row];
          (row ? accept : hide)();
        } };
      return picker;
    },
    onDidCloseTerminal: f => (terminalClosed.add(f), { dispose: () => terminalClosed.delete(f) }),
    createTerminal: ({ shellPath, shellArgs, env }) => { // stub.terminal runs the program and returns its exit code
      const terminal = { show() {}, dispose() {}, exitStatus: undefined };
      setTimeout(() => {
        terminal.exitStatus = { code: stub.terminal(shellPath, shellArgs, env) };
        terminalClosed.forEach(f => f(terminal));
      });
      return terminal;
    },
  },
  workspace: {
    workspaceFolders: folders,
    getWorkspaceFolder: uri => folders.find(f => uri.fsPath === f.uri.fsPath || uri.fsPath.startsWith(f.uri.fsPath + path.sep)),
    getConfiguration: () => ({ get: (key, byDefault) => settings[key] ?? byDefault, update: async (key, value) => { settings[key] = value; } }),
  },
};

const load = Module._load;
Module._load = (request, ...rest) => (request === 'vscode' ? vscode : load(request, ...rest));

module.exports = { vscode, messages, settings, folders, stub };
