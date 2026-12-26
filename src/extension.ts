import * as vscode from 'vscode';
import { readConfig, configView, writeConfigValue, type Config } from './config';
import { createTokenizer, type TokenizerService } from './tokenizer';
import { Session } from './session';
import { StatusBar } from './statusBar';
import { Panel } from './panel';
import { savePng } from './export';
import type { WebviewToHost } from './types';
import { CMD, CFG_KEY, CONFIG_SECTION, MSG, STATE, STOP_ON } from './protocol';
import { L, commandButtons, exportReportFailure, setLocale } from './i18n';

const SAVE_WINDOW_TIMEOUT_MS = 500;
const DEBOUNCE_MS = 120;
const SLOW_DEBOUNCE_MS = 300;
const SLOW_TEXT_CHARS = 100_000;
/** 空闲边界调度的最小等待，避免时钟抖动导致密集空转 */
const MIN_IDLE_REFRESH_MS = 16;

let cfg: Config;
let session: Session;
let tokenizer: TokenizerService | null = null;
let statusBar: StatusBar;
let panel: Panel;

let saveWindowActive = false;
let saveWindowTimer: ReturnType<typeof setTimeout> | undefined;
let commitTimer: ReturnType<typeof setTimeout> | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  cfg = readConfig();
  setLocale(cfg.locale);
  session = new Session(cfg.activeThreshold, Date.now());
  statusBar = new StatusBar();
  panel = new Panel(context.extensionUri, onWebviewMessage);

  context.subscriptions.push(
    vscode.commands.registerCommand(CMD.OPEN_PANEL, () => panel.show()),
    vscode.commands.registerCommand(CMD.START, () => commandStart()),
    vscode.commands.registerCommand(CMD.STOP, () => stopSession()),
    vscode.commands.registerCommand(CMD.RESET, () => commandReset()),
    vscode.commands.registerCommand(CMD.EXPORT, () => panel.requestExport()),
    vscode.commands.registerCommand(CMD.TOGGLE_FREEZE, () => commandToggleFreeze()),
    vscode.workspace.onDidChangeTextDocument(onDidChange),
    vscode.workspace.onWillSaveTextDocument(onWillSave),
    vscode.workspace.onDidSaveTextDocument(onDidSave),
    vscode.workspace.onDidChangeConfiguration(onConfigChange),
    { dispose: () => statusBar.dispose() },
    { dispose: () => panel.dispose() },
    {
      dispose: () => {
        if (idleTimer) clearTimeout(idleTimer);
        if (commitTimer) clearTimeout(commitTimer);
        if (saveWindowTimer) clearTimeout(saveWindowTimer);
      },
    },
  );

  refresh(); // 事件驱动 + 空闲边界调度，不再 4Hz 无条件全量刷新
  void loadTokenizer(context);
}

export function deactivate(): void {
  // 会话数据只在内存，不持久化
}

/* ---------------- 分词器加载（异步，Remote 友好） ---------------- */

async function loadTokenizer(context: vscode.ExtensionContext): Promise<void> {
  try {
    const jsonUri = vscode.Uri.joinPath(context.extensionUri, 'media', 'tokenizer.json');
    const cfgUri = vscode.Uri.joinPath(context.extensionUri, 'media', 'tokenizer_config.json');
    const [a, b] = await Promise.all([
      vscode.workspace.fs.readFile(jsonUri),
      vscode.workspace.fs.readFile(cfgUri),
    ]);
    const dec = new TextDecoder();
    tokenizer = createTokenizer(dec.decode(a), dec.decode(b));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    tokenizer = {
      ready: false,
      error: message,
      encode: () => ({ count: -1, error: message }),
    };
  }
  // 加载完成后一次性补算加载期间产生的变更，绝不静默丢弃数据
  scheduleCommit();
  refresh();
}

/* ---------------- 文档变更 ---------------- */

function isCountableDocument(doc: vscode.TextDocument): boolean {
  const scheme = doc.uri.scheme;
  if (scheme !== 'file' && scheme !== 'untitled') return false;
  // diff / 内部只读视图按 URI 特征排除
  const raw = doc.uri.toString().toLowerCase();
  if (raw.includes('vscode-diff') || raw.includes('git-diff') || raw.includes('?diff')) return false;
  return true;
}

function newSession(wallMs: number): void {
  session = new Session(cfg.activeThreshold, wallMs);
  session.tokenizerReady = tokenizer?.ready ?? false;
  session.error = session.tokenizerReady ? null : (tokenizer?.error ?? null);
}

function onDidChange(e: vscode.TextDocumentChangeEvent): void {
  if (!isCountableDocument(e.document)) return;
  if (e.contentChanges.length === 0) return;

  // 保存静默窗口优先级最高：
  // - excludeSaveWindow=true（默认）：窗口内变更一律丢弃（不计入、不推进时间轴、不触发恢复 / 新会话）
  // - excludeSaveWindow=false：窗口内变更按普通输入计入（含 formatOnSave 等保存时格式化）
  //   但 stopped / frozen 态仍一律丢弃：不改定格读数、不误开新会话、不触发恢复
  if (saveWindowActive && cfg.excludeSaveWindow) return;
  if (saveWindowActive && session.state !== STATE.RUNNING) return;

  const now = Date.now();
  const docKey = e.document.uri.toString();
  let skipDelta = false;
  if (session.state === STATE.STOPPED) {
    newSession(now);
    skipDelta = true; // 新会话首次事件不贡献 Δt
  } else if (session.state === STATE.FROZEN) {
    session.endFreeze(now);
    skipDelta = true; // 恢复的第一次变更间隔不贡献 Δt
  }

  for (const change of e.contentChanges) {
    session.recordChange(
      {
        rangeOffset: change.rangeOffset,
        rangeLength: change.rangeLength,
        text: change.text,
      },
      now,
      cfg.activeThreshold,
      skipDelta,
      docKey,
    );
    skipDelta = false;
  }
  scheduleCommit();
}

/* ---------------- 保存窗口与停止 ---------------- */

/** 本轮保存周期里 willSave 已到、didSave 未到的文档（Save All 会有多个） */
let saveWindowPending = new Set<string>();
/** 其中 reason === Manual 的文档 */
let saveWindowManual = new Set<string>();

function openSaveWindow(): void {
  if (saveWindowActive) return; // 周期已开始；Save All 不重置兜底计时器
  saveWindowActive = true;
  saveWindowPending = new Set();
  saveWindowManual = new Set();
  saveWindowTimer = setTimeout(() => {
    saveWindowTimer = undefined;
    closeSaveWindow();
  }, SAVE_WINDOW_TIMEOUT_MS);
}

function closeSaveWindow(): void {
  saveWindowActive = false;
  if (saveWindowTimer) {
    clearTimeout(saveWindowTimer);
    saveWindowTimer = undefined;
  }
  saveWindowPending.clear();
  saveWindowManual.clear();
}

/** onDidSave 没有 reason，用 files.autoSave 排除自动保存（自动保存不停止会话） */
function isAutoSave(doc: vscode.TextDocument): boolean {
  try {
    return vscode.workspace.getConfiguration('files', doc.uri).get<string>('autoSave', 'off') !== 'off';
  } catch {
    return false;
  }
}

function onWillSave(e: vscode.TextDocumentWillSaveEvent): void {
  // 只认普通文本编辑器：用户设置/快捷键等配置文档（vscode-userdata 等）的保存
  // 不能触发停止，也不能打开静默窗口，否则改完阈值后下一次输入会被误判成新会话
  if (!isCountableDocument(e.document)) return;
  openSaveWindow();
  const key = e.document.uri.toString();
  saveWindowPending.add(key);
  const manual = e.reason === vscode.TextDocumentSaveReason.Manual;
  if (manual) saveWindowManual.add(key);
  if (manual && cfg.stopOn === STOP_ON.ON_SAVE) stopSession();
}

function onDidSave(e: vscode.TextDocument): void {
  if (!isCountableDocument(e)) return;
  const key = e.uri.toString();
  const hadWillSave = saveWindowActive && saveWindowPending.delete(key);
  const wasManual = hadWillSave && saveWindowManual.delete(key);

  if (!hadWillSave) {
    // willSave 缺席时由 didSave 补做停止判断。
    // 静默窗口留到兜底超时才关，期间变更照常被排除；不回溯已定格数据。
    // 该 didSave 已完成，不进 pending；窗口由兜底超时关闭
    if (!saveWindowActive) openSaveWindow();
    if (cfg.stopOn === STOP_ON.ON_SAVE && !isAutoSave(e)) stopSession();
    return;
  }

  // willSave 在场：正常路径下 Manual 已在 onWillSave 停过；这里只做幂等兜底
  if (wasManual && cfg.stopOn === STOP_ON.ON_SAVE && session.state !== STATE.STOPPED) stopSession();
  // Save All：只有全部文档都 didSave 才关窗口，避免其余文档的格式化变更被计入
  if (saveWindowPending.size === 0) closeSaveWindow();
}

function stopSession(): void {
  if (session.state === STATE.STOPPED) return;
  flushCommit();
  session.stop(Date.now());
  refresh();
}

/* ---------------- 重分词节流 ---------------- */

function scheduleCommit(): void {
  const slow = session.text.length >= SLOW_TEXT_CHARS;
  session.slowMode = slow;
  const delay = slow ? SLOW_DEBOUNCE_MS : DEBOUNCE_MS;
  if (commitTimer) clearTimeout(commitTimer);
  commitTimer = setTimeout(() => {
    commitTimer = undefined;
    commitOnce();
  }, delay);
}

function flushCommit(): void {
  if (commitTimer) {
    clearTimeout(commitTimer);
    commitTimer = undefined;
    commitOnce();
  }
}

function commitOnce(): void {
  if (!tokenizer) return; // 分词器仍在加载，等加载完成后补算
  const result = tokenizer.encode(session.text);
  if (result.count < 0 || !tokenizer.ready) {
    // 时间轴继续推进、净贡献文本保留，但不更新 token 数、不产生曲线点（不留平台）；
    // 失败原因如实保留给状态栏 / 面板，恢复后一次性补算，绝不静默丢弃数据。
    session.tokenizerReady = false;
    session.error = result.error ?? tokenizer.error ?? null;
    session.hold();
  } else {
    session.tokenizerReady = true;
    session.error = null;
    session.commit(result.count);
  }
  refresh();
}

/* ---------------- 配置热更新（不回溯） ---------------- */

function onConfigChange(e: vscode.ConfigurationChangeEvent): void {
  const prevThreshold = cfg.activeThreshold;
  cfg = readConfig();
  setLocale(cfg.locale);
  if (
    e.affectsConfiguration(`${CONFIG_SECTION}.${CFG_KEY.ACTIVE_THRESHOLD}`) &&
    prevThreshold !== cfg.activeThreshold
  ) {
    session.addThresholdChange(cfg.activeThreshold, Date.now());
  }
  refresh();
}

/* ---------------- 命令 ---------------- */

function commandStart(): void {
  const now = Date.now();
  if (session.state === STATE.STOPPED) newSession(now);
  else if (session.state === STATE.FROZEN) session.endFreeze(now);
  refresh();
}

function commandReset(): void {
  if (commitTimer) {
    clearTimeout(commitTimer);
    commitTimer = undefined;
  }
  newSession(Date.now());
  refresh();
}

function commandToggleFreeze(): void {
  if (session.state === STATE.STOPPED) return; // 停止优先
  const now = Date.now();
  if (session.state === STATE.FROZEN) {
    session.endFreeze(now); // 再按一次立即解除，不等新输入
  } else {
    flushCommit();
    session.startFreeze(now);
  }
  refresh();
}

/* ---------------- Webview 消息与刷新 ---------------- */

/** 设置界面允许触发的命令白名单：直接由按钮清单派生，不重复定义命令 ID */
const PANEL_COMMANDS: readonly string[] = commandButtons().map((b) => b.command);

function onWebviewMessage(msg: WebviewToHost): void {
  switch (msg.type) {
    case MSG.READY:
      panel.onReady();
      break;
    case MSG.EXPORT_PNG:
      void savePng(msg.dataUrl);
      break;
    case MSG.EXPORT_FAILED:
      void vscode.window.showErrorMessage(exportReportFailure(msg.message));
      break;
    case MSG.SET_CONFIG:
      void writeConfigValue(msg.key, msg.value).then((accepted) => {
        if (!accepted) {
          void panel.notifyConfigRejected();
          void vscode.window.showErrorMessage(L().configRejected);
        }
      });
      break;
    case MSG.RUN_COMMAND:
      if (PANEL_COMMANDS.includes(msg.command)) {
        void vscode.commands.executeCommand(msg.command);
      }
      break;
  }
}

/**
 * 只在「下一次可能出现可见变化」时安排一次刷新：
 * 停下不打字后读数不变，就不再跑 O(n) 快照 / 全量 postMessage / 曲线重绘。
 * 唯一随时间变化的读数是停顿超阈值时的速度钳零，边界时刻精确到这里。
 * 面板里的会话范围结束时间在 Webview 侧用 1 秒 O(1) tick 更新，不走本管线。
 */
function scheduleIdleRefresh(): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
  const boundary = session.nextIdleBoundaryMs(cfg.activeThreshold, Date.now());
  if (boundary === null) return;
  const wait = boundary - Date.now();
  if (wait <= 0) return; // 边界已过，读数不会再变，绝不空转
  idleTimer = setTimeout(() => {
    idleTimer = undefined;
    refresh(); // 末尾重新调度
  }, Math.max(MIN_IDLE_REFRESH_MS, wait));
}

function refresh(): void {
  const snap = session.snapshot(cfg.unitStyle, cfg.activeThreshold, Date.now());
  statusBar.update(snap);
  panel.update(snap, configView(cfg));
  scheduleIdleRefresh();
}
