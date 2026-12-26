/**
 * 冒烟测试：用最小化的假 vscode API 真正加载构建产物 dist/extension.js，
 * 验证分词器加载、净增量计数、删字回落、保存停止、新会话、单位切换。
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const root = path.resolve(__dirname, '..');
const handlers = {};
const configWrites = [];
const commandCalls = [];
let postCount = 0;
const registeredCommands = new Map();
const statusItem = {
  name: '', command: '', text: '', tooltip: '',
  show() {}, dispose() {},
};
const disposable = () => ({ dispose() {} });

const fakeVscode = {
  StatusBarAlignment: { Left: 1, Right: 2 },
  ViewColumn: { Active: -1, Beside: -2 },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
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
        cspSource: 'vscode-resource:',
        html: '',
        asWebviewUri: (u) => ({ toString: () => `vscode-resource:${u.fsPath || u.path}` }),
        onDidReceiveMessage(cb) { handlers.webviewMessage = cb; return disposable(); },
        postMessage: async () => { postCount++; return true; },
      },
      onDidDispose: () => disposable(),
      reveal() {},
      dispose() {},
    }),
    showSaveDialog: async () => undefined,
    showInformationMessage: async () => undefined,
    showErrorMessage: async () => undefined,
  },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: () => ({
      get: (_key, dflt) => dflt,
      update: async (key, value, target) => { configWrites.push({ key, value, target }); },
    }),
    onDidChangeTextDocument(cb) { handlers.change = cb; return disposable(); },
    onWillSaveTextDocument(cb) { handlers.willSave = cb; return disposable(); },
    onDidSaveTextDocument(cb) { handlers.didSave = cb; return disposable(); },
    onDidChangeConfiguration(cb) { handlers.config = cb; return disposable(); },
    fs: {
      readFile: async (uri) => fs.promises.readFile(uri.fsPath),
      writeFile: async () => {},
    },
  },
  commands: {
    registerCommand(name, cb) { registeredCommands.set(name, cb); return disposable(); },
    executeCommand: async (name, ...args) => {
      commandCalls.push(name);
      const cb = registeredCommands.get(name);
      if (cb) return cb(...args);
      return undefined;
    },
  },
  env: { openExternal: async () => true, language: 'zh-cn' },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  return originalLoad.call(this, request, parent, isMain);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

function change(text, rangeOffset = 0, rangeLength = 0) {
  changeIn(text, 'file:///tmp/smoke.ts', rangeOffset, rangeLength);
}

function changeIn(text, uri, rangeOffset = 0, rangeLength = 0) {
  handlers.change({
    document: { uri: { scheme: 'file', toString: () => uri, fsPath: uri } },
    contentChanges: [{ rangeOffset, rangeLength, text }],
  });
}

// 记录宿主是否注册了周期性定时器（自查：不应再有 4Hz 全量刷新）
const intervals = [];
const realSetInterval = global.setInterval;
global.setInterval = (...args) => {
  intervals.push(args);
  return realSetInterval(...args);
};

(async () => {
  const ext = require(path.join(root, 'dist', 'extension.js'));
  const subscriptions = [];
  const context = {
    extensionUri: { fsPath: root, path: root, scheme: 'file' },
    subscriptions,
  };
  await ext.activate(context);
  ok('activate 未抛错', true);
  ok('注册了订阅', subscriptions.length >= 10, String(subscriptions.length));
  ok('宿主无 4Hz 周期性全量刷新', intervals.length === 0, String(intervals.length));

  await sleep(600); // 等分词器异步加载 + 120ms debounce
  ok('状态栏已初始化', statusItem.text.includes('token/s'), statusItem.text);
  ok('tooltip 标注 60 秒平均', statusItem.tooltip.includes('最近 60 秒平均'));

  change('Hello world');
  await sleep(250);
  ok('Hello world → 2 token', statusItem.text.includes('2 token'), statusItem.text);

  change(' const x = 1;', 11, 0);
  await sleep(250);
  ok('追加后 token 增加', /\b8 token\b/.test(statusItem.text), statusItem.text);

  change('', 11, 13); // 删掉刚追加的 ' const x = 1;'（13 字符）
  await sleep(250);
  ok('删字后计数回落', /\b2 token\b/.test(statusItem.text), statusItem.text);

  handlers.willSave({ reason: 1, document: { uri: { scheme: 'file', toString: () => 'file:///tmp/smoke.ts' } } });
  await sleep(50);
  ok('手动保存后停止定格', statusItem.text.startsWith('⏸ '), statusItem.text);

  change('应在保存窗口内被排除');
  await sleep(200);
  ok('保存窗口内变更被排除', statusItem.text.startsWith('⏸ ') && statusItem.text.includes('2 token'), statusItem.text);

  handlers.didSave({ uri: { scheme: 'file', toString: () => 'file:///tmp/smoke.ts' } });
  change('again');
  await sleep(250);
  ok('窗口解除后新输入开新会话', !statusItem.text.startsWith('⏸ '), statusItem.text);
  ok('新会话计数已重置', !statusItem.text.includes('2 token'), statusItem.text);

  // 单位切换：通过配置变更回调把 unitStyle 切成 tok
  const cfg = {
    get: (key, dflt) => (key === 'unitStyle' ? 'tok' : dflt),
    update: async (key, value, target) => { configWrites.push({ key, value, target }); },
  };
  fakeVscode.workspace.getConfiguration = () => cfg;
  handlers.config({ affectsConfiguration: (k) => k === 'typingTps.unitStyle' });
  ok('unitStyle=tok 状态栏', statusItem.text.includes('tok/s') && statusItem.text.includes(' tok'), statusItem.text);
  ok('术语位不受影响（tooltip 仍含总用时）', statusItem.tooltip.includes('总用时'));

  // 打开面板 → 拿到 Webview 消息通道
  await fakeVscode.commands.executeCommand('typingTps.openPanel');
  ok('面板消息通道已注册', typeof handlers.webviewMessage === 'function');

  // 设置界面：合法写入
  handlers.webviewMessage({ type: 'setConfig', key: 'activeThreshold', value: 0 });
  await sleep(100);
  const w0 = configWrites.find((w) => w.key === 'activeThreshold');
  ok('设置界面写入阈值', !!w0 && w0.value === 0 && w0.target === 1, JSON.stringify(w0));

  handlers.webviewMessage({ type: 'setConfig', key: 'exportFields', value: ['peakSpeed', 'freezeCount', '__evil__'] });
  await sleep(100);
  const w1 = configWrites.filter((w) => w.key === 'exportFields').pop();
  ok('导出字段过滤非法值', !!w1 && w1.value.length === 2 && w1.value.includes('freezeCount'), JSON.stringify(w1));

  // 设置界面：非法键 / 非法值不写入
  const before = configWrites.length;
  handlers.webviewMessage({ type: 'setConfig', key: 'arbitraryKey', value: 'x' });
  handlers.webviewMessage({ type: 'setConfig', key: 'stopOn', value: 'nonsense' });
  await sleep(100);
  ok('非法键与非法值被拒绝', configWrites.length === before, String(configWrites.length - before));

  // 命令按钮：白名单内执行，白名单外不执行
  const beforeCmds = commandCalls.length;
  handlers.webviewMessage({ type: 'runCommand', command: 'typingTps.reset' });
  await sleep(100);
  ok('按钮命令被执行', commandCalls.includes('typingTps.reset'));
  handlers.webviewMessage({ type: 'runCommand', command: 'workbench.action.quit' });
  await sleep(100);
  ok('白名单外命令不执行', commandCalls.length === beforeCmds + 1, String(commandCalls.length - beforeCmds));

  // 回归：改阈值 + 配置文档保存不应导致下一次输入重置会话
  await fakeVscode.commands.executeCommand('typingTps.reset');
  await sleep(100);
  change('Hello world');
  await sleep(250);
  ok('回归前置：2 tok', /\b2 tok\b/.test(statusItem.text), statusItem.text);

  handlers.webviewMessage({ type: 'setConfig', key: 'activeThreshold', value: 5 });
  await sleep(100);
  handlers.willSave({
    reason: 1,
    document: { uri: { scheme: 'vscode-userdata', toString: () => 'vscode-userdata:/User/settings.json' } },
  });
  await sleep(100);
  ok('配置文档保存不触发停止', !statusItem.text.startsWith('⏸ '), statusItem.text);

  change(' def', 11, 0);
  await sleep(250);
  ok('改阈值后新输入不重置会话', /\b3 tok\b/.test(statusItem.text), statusItem.text);
  ok('改阈值后状态仍为运行', !statusItem.text.startsWith('⏸ ') && !statusItem.text.startsWith('❄ '), statusItem.text);

  // willSave 缺席时，didSave 补做停止判断
  handlers.didSave({ uri: { scheme: 'file', toString: () => 'file:///tmp/no-willsave.ts' } });
  await sleep(100);
  ok('willSave 缺席时 didSave 补停', statusItem.text.startsWith('⏸ '), statusItem.text);
  // 补停分支的静默窗口由兜底超时关闭
  const beforeTail = statusItem.text;
  change('迟到格式化');
  await sleep(200);
  ok('补停后的静默窗口仍排除变更', statusItem.text === beforeTail, statusItem.text);
  await sleep(400); // 等 500ms 兜底超时

  // Save All 竞态（用自动保存 reason 开窗口，不触发停止）
  await fakeVscode.commands.executeCommand('typingTps.reset');
  await sleep(100);
  change('Hello world');
  await sleep(250);
  const saveAllBase = statusItem.text;
  const A = 'file:///tmp/a.ts';
  const B = 'file:///tmp/b.ts';
  handlers.willSave({ reason: 2, document: { uri: { scheme: 'file', toString: () => A } } });
  handlers.willSave({ reason: 2, document: { uri: { scheme: 'file', toString: () => B } } });
  handlers.didSave({ uri: { scheme: 'file', toString: () => A } });
  changeIn('A 格式化改动', B);
  await sleep(200);
  ok('Save All 首个 didSave 后窗口仍开，B 变更被排除', statusItem.text === saveAllBase, statusItem.text);
  handlers.didSave({ uri: { scheme: 'file', toString: () => B } });

  // 跨文件独立坐标系（宿主层）
  await fakeVscode.commands.executeCommand('typingTps.reset');
  await sleep(100);
  changeIn('Hello', 'file:///tmp/x.ts');
  changeIn('World', 'file:///tmp/y.ts');
  await sleep(250);
  ok('跨文件两处贡献都计入', /\b2 tok\b/.test(statusItem.text), statusItem.text); // 'HelloWorld' = 2 tok
  const crossBase = statusItem.text;
  changeIn('', 'file:///tmp/y.ts', 0, 5);
  await sleep(250);
  ok('删除 B 文件贡献后回落且 A 不受损', /\b1 tok\b/.test(statusItem.text), `${crossBase} → ${statusItem.text}`);

  // 停下不打字后读数不变，不应再有 4Hz 全量快照推送
  await sleep(300);
  const beforeIdle = postCount;
  await sleep(1200);
  ok('停下后无 4Hz 全量刷新', postCount - beforeIdle <= 1, `1.2s 内推送 ${postCount - beforeIdle} 次`);

  /* ---------- 保存时格式化变更可计入 + 导出开关状态字段 ---------- */
  // 动态配置：让宿主能重读到 excludeSaveWindow / stopOn 的热更新
  const cfgData = {
    unitStyle: 'tok',
    excludeSaveWindow: true,
    stopOn: 'onSave',
    activeThreshold: 3.0,
    exportFields: ['peakSpeed', 'minSpeed', 'avgTokenPerSec', 'totalDuration', 'totalTokens', 'activeThresholdHistory'],
  };
  fakeVscode.workspace.getConfiguration = () => ({
    get: (key, dflt) => (key in cfgData ? cfgData[key] : dflt),
    update: async (key, value, target) => { configWrites.push({ key, value, target }); },
  });
  const hotConfig = () => handlers.config({ affectsConfiguration: () => true });
  const D = { uri: { scheme: 'file', toString: () => 'file:///tmp/fmt.ts' } };
  const reset = async () => {
    await fakeVscode.commands.executeCommand('typingTps.reset');
    await sleep(100);
  };

  handlers.webviewMessage({
    type: 'setConfig', key: 'exportFields', value: ['peakSpeed', 'formattingIncluded', '__evil__'],
  });
  await sleep(100);
  const wFmt = configWrites.filter((w) => w.key === 'exportFields').pop();
  ok('formattingIncluded 在导出字段白名单内',
    !!wFmt && wFmt.value.length === 2 && wFmt.value.includes('formattingIncluded'), JSON.stringify(wFmt));

  // 关掉排除 + stopOn=manual：保存窗口内变更按普通输入计入
  cfgData.excludeSaveWindow = false;
  cfgData.stopOn = 'manual';
  hotConfig();
  await reset();
  change('Hello world');
  await sleep(250);
  ok('计入前置：2 tok', /\b2 tok\b/.test(statusItem.text), statusItem.text);
  handlers.willSave({ reason: 1, document: D });
  change(' const x = 1;', 11, 0); // 模拟 formatOnSave 在窗口内产生的变更
  await sleep(250);
  ok('关闭排除后保存窗口内格式化变更计入', /\b8 tok\b/.test(statusItem.text), statusItem.text);
  handlers.didSave(D);

  // stopOn=onSave 时手动保存先定格，窗口内变更仍不计入、不改定格读数
  cfgData.stopOn = 'onSave';
  hotConfig();
  await reset();
  change('Hello world');
  await sleep(250);
  handlers.willSave({ reason: 1, document: D });
  await sleep(50);
  const stoppedText = statusItem.text;
  ok('停止定格前置', stoppedText.startsWith('⏸ '), stoppedText);
  change(' const x = 1;', 11, 0);
  await sleep(250);
  ok('stopOn=onSave 时窗口内变更仍不计入、不改定格读数', statusItem.text === stoppedText, statusItem.text);
  handlers.didSave(D);

  // 定格态：窗口内变更不触发恢复（保住「保存窗口 > 手动定格」优先级）
  await reset();
  change('Hello world');
  await sleep(250);
  await fakeVscode.commands.executeCommand('typingTps.toggleFreeze');
  await sleep(50);
  ok('定格前置', statusItem.text.startsWith('❄ '), statusItem.text);
  handlers.willSave({ reason: 2, document: D }); // 自动保存，不停止
  change('xyz', 11, 0);
  await sleep(250);
  ok('定格态下窗口内变更不触发恢复', statusItem.text.startsWith('❄ '), statusItem.text);
  handlers.didSave(D);
  await fakeVscode.commands.executeCommand('typingTps.toggleFreeze');

  // 回到默认排除：窗口内变更继续被丢弃（原行为不被破坏）
  cfgData.excludeSaveWindow = true;
  hotConfig();
  await reset();
  change('Hello world');
  await sleep(250);
  const beforeExclude = statusItem.text;
  handlers.willSave({ reason: 2, document: D });
  change(' const x = 1;', 11, 0);
  await sleep(250);
  ok('恢复默认排除后窗口内变更被丢弃', statusItem.text === beforeExclude, `${beforeExclude} → ${statusItem.text}`);
  handlers.didSave(D);

  /* ---------- 界面语言：系统语言 / 设置切换 ---------- */
  // 自动模式：VS Code 显示语言为英文时，界面文案切英文，数值与前缀不变
  const textBeforeLocale = statusItem.text;
  fakeVscode.env.language = 'en';
  hotConfig();
  ok('自动模式切英文 tooltip', statusItem.tooltip.includes('Last 60 seconds'), statusItem.tooltip);
  ok('切英文不改读数与 ⌨ 前缀', statusItem.text === textBeforeLocale, statusItem.text);
  ok('切英文后 tooltip 无中文', !/[\u4e00-\u9fff]/.test(statusItem.tooltip));

  // 设置项显式指定中文，覆盖英文系统语言
  cfgData.language = 'zh-cn';
  hotConfig();
  ok('显式中文覆盖英文系统', statusItem.tooltip.includes('最近 60 秒平均'), statusItem.tooltip);

  // 设置项显式指定英文，覆盖中文系统语言
  fakeVscode.env.language = 'zh-cn';
  cfgData.language = 'en';
  hotConfig();
  ok('显式英文覆盖中文系统', statusItem.tooltip.includes('Last 60 seconds'), statusItem.tooltip);

  // 语言设置写入白名单与非法值拒绝
  const beforeLangWrites = configWrites.length;
  handlers.webviewMessage({ type: 'setConfig', key: 'language', value: 'zh-cn' });
  await sleep(100);
  const wLang = configWrites.filter((w) => w.key === 'language').pop();
  ok('设置界面写入 language', !!wLang && wLang.value === 'zh-cn', JSON.stringify(wLang));
  handlers.webviewMessage({ type: 'setConfig', key: 'language', value: 'fr' });
  await sleep(100);
  ok('非法 language 值被拒绝', configWrites.length === beforeLangWrites + 1, String(configWrites.length - beforeLangWrites));

  console.log(`\n=== 冒烟结果：${pass} 通过 / ${fail} 失败 ===`);
  if (typeof ext.deactivate === 'function') ext.deactivate();
  process.exit(fail > 0 ? 1 : 0);
})().catch((err) => {
  console.error('冒烟测试异常：', err);
  process.exit(1);
});
