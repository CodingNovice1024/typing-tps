/**
 * 分词器加载失败时的宿主级冒烟：
 * - 失败原因不被吞（状态栏 tooltip / 面板快照都能看到）；
 * - 失败期间不打曲线点、不留水平平台，但时间轴照常推进；
 * - 输入数据不丢（净贡献文本保留在会话缓冲区里）。
 */
const path = require('path');
const Module = require('module');

const root = path.resolve(__dirname, '..');
const handlers = {};
const statusItem = { name: '', command: '', text: '', tooltip: '', show() {}, dispose() {} };
let lastSnapshot = null;
const disposable = () => ({ dispose() {} });
const registeredCommands = new Map();
const FAIL_REASON = 'tokenizer.json missing (simulated)';

const fakeVscode = {
  StatusBarAlignment: { Left: 1, Right: 2 },
  ViewColumn: { Active: -1, Beside: -2 },
  ConfigurationTarget: { Global: 1 },
  TextDocumentSaveReason: { Manual: 1, AfterDelay: 2, FocusOut: 3 },
  Uri: {
    joinPath(base, ...parts) {
      const fsPath = path.join(base.fsPath || base.path || '/', ...parts);
      return { fsPath, path: fsPath, scheme: 'file', toString: () => `file://${fsPath}` };
    },
    file(p) { return { fsPath: p, path: p, scheme: 'file', toString: () => `file://${p}` }; },
  },
  window: {
    createStatusBarItem: () => statusItem,
    createWebviewPanel: () => ({
      webview: {
        cspSource: 'vscode-resource:', html: '',
        asWebviewUri: (u) => ({ toString: () => `vscode-resource:${u.fsPath || u.path}` }),
        onDidReceiveMessage(cb) { handlers.webviewMessage = cb; return disposable(); },
        postMessage: async (m) => { if (m && m.type === 'update') lastSnapshot = m.snapshot; return true; },
      },
      onDidDispose: () => disposable(), reveal() {}, dispose() {},
    }),
    showSaveDialog: async () => undefined,
    showInformationMessage: async () => undefined,
    showErrorMessage: async () => undefined,
  },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: () => ({ get: (_k, d) => d, update: async () => {} }),
    onDidChangeTextDocument(cb) { handlers.change = cb; return disposable(); },
    onWillSaveTextDocument() { return disposable(); },
    onDidSaveTextDocument() { return disposable(); },
    onDidChangeConfiguration() { return disposable(); },
    fs: {
      readFile: async () => { throw new Error(FAIL_REASON); },
      writeFile: async () => {},
    },
  },
  commands: {
    registerCommand(name, cb) { registeredCommands.set(name, cb); return disposable(); },
    executeCommand: async (name, ...args) => { const cb = registeredCommands.get(name); return cb ? cb(...args) : undefined; },
  },
  env: { openExternal: async () => true },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  return originalLoad.call(this, request, parent, isMain);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

function change(text, rangeOffset = 0, rangeLength = 0) {
  handlers.change({
    document: { uri: { scheme: 'file', toString: () => 'file:///tmp/degrade.ts' } },
    contentChanges: [{ rangeOffset, rangeLength, text }],
  });
}

(async () => {
  const ext = require(path.join(root, 'dist', 'extension.js'));
  await ext.activate({ extensionUri: { fsPath: root, path: root, scheme: 'file' }, subscriptions: [] });
  await sleep(600); // 分词器加载失败 + 补算 debounce
  await fakeVscode.commands.executeCommand('typingTps.openPanel');
  handlers.webviewMessage({ type: 'ready' });
  await sleep(60);

  ok('降级后状态栏仍可用', statusItem.text.includes('token/s'), statusItem.text);
  ok('tooltip 带失败原因', statusItem.tooltip.includes(FAIL_REASON), statusItem.tooltip);
  ok('快照标记分词器不可用', !!lastSnapshot && lastSnapshot.tokenizerReady === false);
  ok('快照 error 保留原始原因', !!lastSnapshot && lastSnapshot.error === FAIL_REASON,
    String(lastSnapshot && lastSnapshot.error));

  for (let i = 0; i < 3; i++) {
    change(`x${i}`, i, 0);
    await sleep(220); // 超过 120ms debounce，每次都会尝试重分词
  }
  ok('失败期间不产生曲线点（无平台）', !!lastSnapshot && lastSnapshot.points.length === 0,
    String(lastSnapshot && lastSnapshot.points.length));
  ok('失败期间 token 数保持不变', !!lastSnapshot && lastSnapshot.tokens === 0,
    String(lastSnapshot && lastSnapshot.tokens));
  ok('失败期间字符数照常累计（数据不丢）', !!lastSnapshot && lastSnapshot.chars === 6,
    String(lastSnapshot && lastSnapshot.chars));
  ok('失败期间时间轴照常推进', !!lastSnapshot && lastSnapshot.totalEffectiveSec > 0,
    String(lastSnapshot && lastSnapshot.totalEffectiveSec));

  console.log(`\n=== 降级冒烟：${pass} 通过 / ${fail} 失败 ===`);
  if (typeof ext.deactivate === 'function') ext.deactivate();
  process.exit(fail > 0 ? 1 : 0);
})().catch((err) => { console.error('降级冒烟异常：', err); process.exit(1); });
