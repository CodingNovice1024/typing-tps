import type { LiveSnapshot, Locale, SessionState, UnitStyle } from './types';
import { CFG_KEY, CMD, FIELD, LANGUAGE, LOCALE, STATE, UNIT_STYLE } from './protocol';
import { formatSpeed, formatCpm, formatCount, formatDuration, wallClock } from './units';

/** 中文术语位恒为 token，绝不随 unitStyle 变化；英文术语位同样是 token */
export const TERM_TOKEN = 'token';

/** 单位位：速率 */
export function speedUnit(style: UnitStyle): string {
  return style === UNIT_STYLE.TOK ? 'tok/s' : 'token/s';
}

/** 单位位：计数 */
export function countUnit(style: UnitStyle): string {
  return style === UNIT_STYLE.TOK ? 'tok' : 'token';
}

/**
 * 所有用户可见文案的唯一来源（message catalog / SSOT）：中文与英文各一份 Strings，
 * 由 setLocale 切换，宿主、Webview、导出图在调用点通过 L() 读取当前语言。
 * 判定规则：单位位（数字后缀、速率单位、轴标签）随 unitStyle 切换；
 * 中文叙述里把 token 当名词用的术语位恒保持 token。
 * 控制流标识符（消息 type、命令 ID、设置键、字段键）在 protocol.ts，不在此文件。
 */
export interface Strings {
  localeTag: string;
  panelTitle: string;
  statusItemName: string;
  reportTitle: string;
  panelSubtitle: string;
  tokenizerUnavailable: string;
  slowModeHint: string;
  clickToOpen: string;
  waitingForInput: string;
  pngFilterLabel: string;
  openFile: string;
  openFolder: string;
  /** 导出图图例条的左 / 右轴标注 */
  legendLeftAxis(text: string): string;
  legendRightAxis(text: string): string;
  cardFreezeCount: string;
  cardFreezeDuration: string;
  exportNoData: string;
  exportCanvasUnavailable: string;
  exportErrorInvalidData: string;
  /** 全 0 / 无数据时显示 */
  dash: string;
  thresholdOff: string;
  reasonSeparator: string;
  historyWall(tWall: string): string;
  stateLabel: Record<SessionState, string>;
  tooltipTitle: string;
  tooltipTotalLabel: string;
  tooltipAverageLabel: string;
  tooltipThresholdLabel: string;
  tooltipStartedLabel: string;
  tooltipFrozenLine: string;
  tooltipStoppedLine: string;
  cardPeak: string;
  cardMinLabel(unit: string): string;
  cardAvgLabel(unit: string): string;
  cardDuration: string;
  cardTotalTokens: string;
  cardThreshold: string;
  cardThresholdHistory: string;
  cardSessionRange: string;
  legendCumulative: string;
  legendRolling: string;
  legendXAxis: string;
  legendFreeze: string;
  legendThresholdMark: string;
  hoverCumulative: string;
  hoverSpeed: string;
  settingsTitle: string;
  settingsHint: string;
  commandsTitle: string;
  noExportFields: string;
  formattingStateLabel: string;
  formattingIncluded: string;
  formattingExcluded: string;
  configSaved: string;
  configRejected: string;
  settingsLabels: Record<string, string>;
  commandButtons: ReadonlyArray<{ command: string; label: string }>;
  exportFieldLabels: Record<string, string>;
  exportErrorRetry(msg: string): string;
  exportSuccess(fileName: string): string;
  exportReportFailure(msg: string): string;
  reportSessionRange(start: string, end: string): string;
  reportFooter(avgLabel: string): string;
}

/* ---------------- 英文 catalog（默认） ---------------- */

const EN: Strings = {
  localeTag: 'en',
  panelTitle: 'TypingTPS · Typing Speed',
  statusItemName: 'TypingTPS',
  reportTitle: 'TypingTPS · Session Report',
  panelSubtitle: 'Scroll to zoom · Drag to pan · Double-click to reset',
  tokenizerUnavailable: 'Tokenizer unavailable',
  slowModeHint: 'Long text, statistics may slow down',
  clickToOpen: 'Click to open panel',
  waitingForInput: 'Waiting for input…',
  pngFilterLabel: 'PNG Image',
  openFile: 'Open File',
  openFolder: 'Show in Folder',
  legendLeftAxis: (text) => `${text} (left axis)`,
  legendRightAxis: (text) => `${text} (right axis)`,
  cardFreezeCount: 'Manual Freezes',
  cardFreezeDuration: 'Total Freeze Time',
  exportNoData: 'No session data',
  exportCanvasUnavailable: 'Canvas 2D unavailable',
  exportErrorInvalidData: 'Export failed: invalid image data (session data unaffected)',
  dash: '—',
  thresholdOff: 'Off',
  reasonSeparator: ': ',
  historyWall: (tWall) => ` (${tWall})`,
  stateLabel: {
    [STATE.RUNNING]: 'Running',
    [STATE.FROZEN]: 'Manually Frozen',
    [STATE.STOPPED]: 'Stopped',
  },
  tooltipTitle: 'TypingTPS · Last 60 seconds (average)',
  tooltipTotalLabel: 'Total',
  tooltipAverageLabel: 'Average',
  tooltipThresholdLabel: 'Active threshold',
  tooltipStartedLabel: 'Started',
  tooltipFrozenLine: 'Manually frozen · resume with new input or the shortcut again',
  tooltipStoppedLine: 'Stopped · next input starts a new session',
  cardPeak: 'Peak Typing Speed',
  cardMinLabel: (unit) => `Minimum Typing Speed (above 0 ${unit})`,
  cardAvgLabel: (unit) => `Average ${unit}`,
  cardDuration: 'Total Duration',
  cardTotalTokens: 'Total Tokens',
  cardThreshold: 'Active Threshold',
  cardThresholdHistory: 'Active Threshold History',
  cardSessionRange: 'Session Time',
  legendCumulative: 'Cumulative Tokens',
  legendRolling: '60s Average',
  legendXAxis: 'Active Time / s',
  legendFreeze: 'Manual Freeze',
  legendThresholdMark: 'Threshold Change',
  hoverCumulative: 'Cumulative',
  hoverSpeed: 'Speed now',
  settingsTitle: 'Settings',
  settingsHint: 'Changes apply immediately; recorded data is unchanged.',
  commandsTitle: 'Actions',
  noExportFields: 'No stats selected — check them in Settings',
  formattingStateLabel: 'Formatting on Save',
  formattingIncluded: 'Included',
  formattingExcluded: 'Excluded',
  configSaved: 'Settings saved',
  configRejected: 'Invalid setting value; not saved',
  settingsLabels: {
    [CFG_KEY.ACTIVE_THRESHOLD]: 'Active Duration (s)',
    activeThresholdHint: 'Pauses longer than this are excluded from total time; 0 includes pauses. Range 0–60, step 0.1',
    [CFG_KEY.STOP_ON]: 'Stop Condition',
    stopOnOnSave: 'Stop on Save (Ctrl+S)',
    stopOnManual: 'Manual Stop Only',
    [CFG_KEY.EXCLUDE_SAVE_WINDOW]: 'Exclude formatting-on-save changes',
    excludeSaveWindowHint:
      'Uncheck to count formatting changes made while saving. With "Stop on Save", the session is already frozen at Ctrl+S, so these changes still do not count — set the stop condition to "Manual Stop Only".',
    [CFG_KEY.UNIT_STYLE]: 'Unit Style',
    unitToken: 'token/s and token',
    unitTok: 'tok/s and tok',
    [CFG_KEY.EXPORT_FIELDS]: 'Stats to Show',
    exportFieldsHint: 'Checked items appear in the panel and the exported image.',
    [CFG_KEY.LANGUAGE]: 'Language',
    languageHint: 'Auto picks Chinese or English from the system language; other or unknown languages use English.',
    languageAuto: 'Auto (system language)',
    languageEn: 'English',
    languageZh: 'Simplified Chinese',
  },
  commandButtons: [
    { command: CMD.START, label: 'Start' },
    { command: CMD.STOP, label: 'Stop & Freeze' },
    { command: CMD.RESET, label: 'Reset Session' },
    { command: CMD.EXPORT, label: 'Export PNG' },
    { command: CMD.TOGGLE_FREEZE, label: 'Freeze / Resume' },
  ],
  exportFieldLabels: {
    [FIELD.PEAK_SPEED]: 'Peak Typing Speed',
    [FIELD.MIN_SPEED]: 'Minimum Typing Speed',
    [FIELD.AVG_TOKEN_PER_SEC]: 'Average Speed',
    [FIELD.TOTAL_DURATION]: 'Total Duration',
    [FIELD.TOTAL_TOKENS]: 'Total Tokens',
    [FIELD.ACTIVE_THRESHOLD_HISTORY]: 'Active Threshold',
    [FIELD.FREEZE_COUNT]: 'Manual Freezes',
    [FIELD.FREEZE_DURATION]: 'Total Freeze Time',
    [FIELD.FORMATTING_INCLUDED]: 'Formatting on Save',
  },
  exportErrorRetry: (msg) => `Export failed: ${msg} (retry possible; session data unaffected)`,
  exportSuccess: (fileName) => `Session report exported: ${fileName}`,
  exportReportFailure: (msg) => `Failed to export session report: ${msg} (session data unaffected)`,
  reportSessionRange: (start, end) => `Session time ${start} — ${end}`,
  reportFooter: (avgLabel) =>
    `Peak / minimum come from the 60s rolling-average series; ${avgLabel} = total tokens / total duration.`,
};

/* ---------------- 简体中文 catalog ---------------- */

const ZH_CN: Strings = {
  localeTag: 'zh-CN',
  panelTitle: 'TypingTPS · 打字速度',
  statusItemName: 'TypingTPS',
  reportTitle: 'TypingTPS · 会话报告',
  panelSubtitle: '滚轮缩放 · 拖拽平移 · 双击复位',
  tokenizerUnavailable: '分词器不可用',
  slowModeHint: '内容较长，统计可能变慢',
  clickToOpen: '点击打开面板',
  waitingForInput: '等待输入…',
  pngFilterLabel: 'PNG 图片',
  openFile: '打开文件',
  openFolder: '所在文件夹',
  legendLeftAxis: (text) => `${text}（左轴）`,
  legendRightAxis: (text) => `${text}（右轴）`,
  cardFreezeCount: '手动定格次数',
  cardFreezeDuration: '定格总时长',
  exportNoData: '暂无会话数据',
  exportCanvasUnavailable: 'Canvas 2D 不可用',
  exportErrorInvalidData: '导出失败：图片数据无效（会话数据未受影响）',
  dash: '—',
  thresholdOff: '关闭',
  reasonSeparator: '：',
  historyWall: (tWall) => `（${tWall}）`,
  stateLabel: {
    [STATE.RUNNING]: '运行中',
    [STATE.FROZEN]: '手动定格',
    [STATE.STOPPED]: '已定格',
  },
  tooltipTitle: 'TypingTPS · 最近 60 秒平均',
  tooltipTotalLabel: '总用时',
  tooltipAverageLabel: '平均',
  tooltipThresholdLabel: '活跃阈值',
  tooltipStartedLabel: '会话开始',
  tooltipFrozenLine: '手动定格中 · 新输入或再按快捷键恢复',
  tooltipStoppedLine: '已定格 · 下一次输入自动开启新会话',
  cardPeak: '最高打字速度',
  cardMinLabel: (unit) => `最低打字速度（0 ${unit} 以上）`,
  cardAvgLabel: (unit) => `平均 ${unit}`,
  cardDuration: '总用时',
  cardTotalTokens: `总 ${TERM_TOKEN} 数`,
  cardThreshold: '当前活跃阈值',
  cardThresholdHistory: '活跃阈值变更史',
  cardSessionRange: '会话时间',
  legendCumulative: `累计 ${TERM_TOKEN}`,
  legendRolling: '60s 平均',
  legendXAxis: '有效时间 / s',
  legendFreeze: '手动定格段',
  legendThresholdMark: '阈值变更',
  hoverCumulative: '累计',
  hoverSpeed: '此刻速度',
  settingsTitle: '设置',
  settingsHint: '改动立即生效，已记录的数据不变。',
  commandsTitle: '操作',
  noExportFields: '没有勾选统计项，可在「设置」里勾选',
  formattingStateLabel: '保存时格式化变更',
  formattingIncluded: '计入',
  formattingExcluded: '已排除',
  configSaved: '设置已保存',
  configRejected: '设置值无效，未写入',
  settingsLabels: {
    [CFG_KEY.ACTIVE_THRESHOLD]: '活跃时长（秒）',
    activeThresholdHint: '停顿超过这个秒数就不计入总用时；设为 0 表示停顿也计时。范围 0–60，步长 0.1',
    [CFG_KEY.STOP_ON]: '停止条件',
    stopOnOnSave: '保存时停止（Ctrl+S）',
    stopOnManual: '仅手动停止',
    [CFG_KEY.EXCLUDE_SAVE_WINDOW]: '不把保存时的自动格式化算作打字',
    excludeSaveWindowHint:
      '取消勾选后，保存时的自动格式化改动也会计入。若停止条件为「保存时停止」，保存时已先定格，这些改动仍不计入，需改为「仅手动停止」。',
    [CFG_KEY.UNIT_STYLE]: '单位样式',
    unitToken: 'token/s 与 token',
    unitTok: 'tok/s 与 tok',
    [CFG_KEY.EXPORT_FIELDS]: '显示哪些统计项',
    exportFieldsHint: '勾选的项会显示在面板和导出图片中。',
    [CFG_KEY.LANGUAGE]: '界面语言',
    languageHint: '自动：依据系统语言选择中文或英文；其他语言或无法判断时使用英文。',
    languageAuto: '自动（跟随系统语言）',
    languageEn: 'English',
    languageZh: '简体中文',
  },
  commandButtons: [
    { command: CMD.START, label: '开始统计' },
    { command: CMD.STOP, label: '停止并定格' },
    { command: CMD.RESET, label: '重置会话' },
    { command: CMD.EXPORT, label: '导出 PNG' },
    { command: CMD.TOGGLE_FREEZE, label: '手动定格 / 恢复' },
  ],
  exportFieldLabels: {
    [FIELD.PEAK_SPEED]: '最高打字速度',
    [FIELD.MIN_SPEED]: '最低打字速度',
    [FIELD.AVG_TOKEN_PER_SEC]: '平均速度',
    [FIELD.TOTAL_DURATION]: '总用时',
    [FIELD.TOTAL_TOKENS]: `总 ${TERM_TOKEN} 数`,
    [FIELD.ACTIVE_THRESHOLD_HISTORY]: '当前活跃阈值',
    [FIELD.FREEZE_COUNT]: '手动定格次数',
    [FIELD.FREEZE_DURATION]: '定格总时长',
    [FIELD.FORMATTING_INCLUDED]: '保存时格式化变更',
  },
  exportErrorRetry: (msg) => `导出失败：${msg}（可重试，会话数据未受影响）`,
  exportSuccess: (fileName) => `会话报告已导出：${fileName}`,
  exportReportFailure: (msg) => `导出会话报告失败：${msg}（会话数据未受影响）`,
  reportSessionRange: (start, end) => `会话时间 ${start} — ${end}`,
  reportFooter: (avgLabel) =>
    `最高 / 最低取自 60s 滚动平均序列；${avgLabel} = 总 ${TERM_TOKEN} 数 / 总用时。`,
};

/* ---------------- locale 切换（唯一收敛点） ---------------- */

const CATALOGS: Record<Locale, Strings> = {
  [LOCALE.EN]: EN,
  [LOCALE.ZH_CN]: ZH_CN,
};

/** 默认英文：系统语言未知或其他语言时都由 resolveLocale 落到 en */
let currentLocale: Locale = LOCALE.EN;

export function setLocale(locale: Locale): void {
  currentLocale = locale === LOCALE.ZH_CN ? LOCALE.ZH_CN : LOCALE.EN;
}

export function getLocale(): Locale {
  return currentLocale;
}

/** 读取当前语言的文案表；所有调用点都在真正渲染时调用，保证切换立即生效 */
export function L(): Strings {
  return CATALOGS[currentLocale];
}

/* ---------------- 由 catalog 组合出的文案 ---------------- */

/** 活跃阈值在 tooltip 里的写法：0s 显示「关闭」/「Off」 */
export function formatThreshold(value: number): string {
  return value === 0 ? L().thresholdOff : `${value.toFixed(1)}s`;
}

export function exportErrorRetry(msg: string): string {
  return L().exportErrorRetry(msg);
}
export function exportSuccess(fileName: string): string {
  return L().exportSuccess(fileName);
}
export function exportReportFailure(msg: string): string {
  return L().exportReportFailure(msg);
}
export function reportSessionRange(start: string, end: string): string {
  return L().reportSessionRange(start, end);
}
export function reportFooter(avgLabel: string): string {
  return L().reportFooter(avgLabel);
}

/** 状态栏前缀三态互斥：运行中 ⌨、停止定格 ⏸、手动定格 ❄ */
function statusBarPrefix(state: SessionState): string {
  if (state === STATE.STOPPED) return '⏸ ';
  if (state === STATE.FROZEN) return '❄ ';
  return '⌨ ';
}

/** 状态栏三件套：前缀 + 速率 + CPM + 计数 */
export function statusBarText(s: LiveSnapshot): string {
  return (
    `${statusBarPrefix(s.state)}${formatSpeed(s.speed)} ${speedUnit(s.unitStyle)}` +
    ` · ${formatCpm(s.cpm)} CPM` +
    ` · ${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`
  );
}

/** 状态栏 hover：总用时 / 平均 / 阈值 / 开始时间 / 状态提示 */
export function statusBarTooltip(s: LiveSnapshot): string {
  const t = L();
  const lines: string[] = [
    t.tooltipTitle,
    `${formatSpeed(s.speed)} ${speedUnit(s.unitStyle)} · ${formatCpm(s.cpm)} CPM · ${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`,
    `${t.tooltipTotalLabel} ${formatDuration(s.totalEffectiveSec)} · ${t.tooltipAverageLabel} ${formatSpeed(s.avgSpeed)} ${speedUnit(s.unitStyle)}`,
    `${t.tooltipThresholdLabel} ${formatThreshold(s.activeThreshold)} · ${t.tooltipStartedLabel} ${wallClock(s.startedAtWall)}`,
  ];
  if (s.state === STATE.FROZEN) lines.push(t.tooltipFrozenLine);
  if (s.state === STATE.STOPPED) lines.push(t.tooltipStoppedLine);
  if (!s.tokenizerReady) lines.push(t.tokenizerUnavailable + (s.error ? `${t.reasonSeparator}${s.error}` : ''));
  if (s.slowMode) lines.push(t.slowModeHint);
  lines.push(t.clickToOpen);
  return lines.join('\n');
}

/** 统计卡标签 */
export function cardLabels(style: UnitStyle) {
  const t = L();
  return {
    peak: t.cardPeak,
    min: t.cardMinLabel(speedUnit(style)),
    avg: t.cardAvgLabel(speedUnit(style)),
    duration: t.cardDuration,
    totalTokens: t.cardTotalTokens,
    threshold: t.cardThreshold,
    thresholdHistory: t.cardThresholdHistory,
    sessionRange: t.cardSessionRange,
  };
}

/** 曲线图例与轴标签 */
export function legendLabels(style: UnitStyle) {
  const t = L();
  return {
    cumulative: t.legendCumulative,
    rolling: t.legendRolling,
    yAxis: countUnit(style),
    xAxis: t.legendXAxis,
    freeze: t.legendFreeze,
    thresholdMark: t.legendThresholdMark,
  };
}

/** hover 浮层：只给读数，不解释口径 */
export function hoverText(
  style: UnitStyle,
  tActive: number,
  tokens: number,
  slope: number,
): string {
  const t = L();
  return [
    `T=${tActive.toFixed(1)} s`,
    `${t.hoverCumulative} ${formatCount(tokens)} ${countUnit(style)}`,
    `${t.hoverSpeed} ${slope >= 0 ? '+' : ''}${slope.toFixed(2)} ${speedUnit(style)}`,
  ].join('\n');
}

/** 导出图统计卡数值 */
export function cardValues(s: LiveSnapshot) {
  return {
    peak: s.peak === null ? L().dash : `${formatSpeed(s.peak)} ${speedUnit(s.unitStyle)}`,
    min: s.min === null ? L().dash : `${formatSpeed(s.min)} ${speedUnit(s.unitStyle)}`,
    avg: `${formatSpeed(s.avgSpeed)} ${speedUnit(s.unitStyle)}`,
    duration: formatDuration(s.totalEffectiveSec),
    totalTokens: `${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`,
    threshold: formatThreshold(s.activeThreshold),
  };
}

/** 阈值变更史的一行 */
export function thresholdHistoryLine(change: { tActive: number; tWall: string; value: number }): string {
  return `T=${change.tActive.toFixed(1)} s${L().historyWall(change.tWall)} → ${formatThreshold(change.value)}`;
}

/**
 * 设置界面里的命令按钮。
 * 不含 `typingTps.openPanel`：设置区本身就在面板里，点它只会 reveal 当前面板，无实际作用；
 * 打开面板仍由状态栏点击与命令面板承担。
 */
export function commandButtons(): ReadonlyArray<{ command: string; label: string }> {
  return L().commandButtons;
}

/** exportFields 复选框的中文名 */
export function exportFieldLabels(): Record<string, string> {
  return L().exportFieldLabels;
}

/** 导出统计卡：formattingIncluded 只记录开关状态，不统计次数或 token */
export function formattingStateLabel(excludeSaveWindow: boolean | undefined): string {
  const t = L();
  // 未拿到配置时按默认（排除）显示
  return excludeSaveWindow === false ? t.formattingIncluded : t.formattingExcluded;
}

/** 语言下拉选项的取值顺序（取值来自 protocol，不在展示层重复定义） */
export function languageOptions(): ReadonlyArray<{ value: string; label: string }> {
  const labels = L().settingsLabels;
  return [
    { value: LANGUAGE.AUTO, label: labels.languageAuto },
    { value: LANGUAGE.EN, label: labels.languageEn },
    { value: LANGUAGE.ZH_CN, label: labels.languageZh },
  ];
}
