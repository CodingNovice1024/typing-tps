import type { LiveSnapshot, SessionState, UnitStyle } from './types';
import { CFG_KEY, CMD, FIELD, STATE, UNIT_STYLE } from './protocol';
import { formatSpeed, formatCpm, formatCount, formatDuration, wallClock } from './units';

/** 中文术语位恒为 token，绝不随 unitStyle 变化 */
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
 * 所有用户可见文案的唯一来源（message catalog / SSOT）。
 * 扩展宿主、Webview、导出图都 import 本文件；其他文件禁止出现 UI 字符串字面量。
 * 判定规则：单位位（数字后缀、速率单位、轴标签）随 unitStyle 切换；
 * 中文叙述里把 token 当名词用的术语位恒保持 token。
 * 控制流标识符（消息 type、命令 ID、设置键、字段键）在 protocol.ts，不在此文件。
 */

export const LOCALE_TAG = 'zh-CN';
export const PANEL_TITLE = 'TypingTPS · 打字速度';
export const STATUS_ITEM_NAME = 'TypingTPS';
export const REPORT_TITLE = 'TypingTPS · 会话报告';
export const PANEL_SUBTITLE = '滚轮缩放 · 拖拽平移 · 双击复位';
export const TOKENIZER_UNAVAILABLE = '分词器不可用';
export const SLOW_MODE_HINT = '内容较长，统计可能变慢';
export const CLICK_TO_OPEN = '点击打开面板';
export const WAITING_FOR_INPUT = '等待输入…';
export const PNG_FILTER_LABEL = 'PNG 图片';
export const OPEN_FILE = '打开文件';
export const OPEN_FOLDER = '所在文件夹';
export const LEGEND_LEFT_AXIS = '（左轴）';
export const LEGEND_RIGHT_AXIS = '（右轴）';
export const CARD_FREEZE_COUNT = '手动定格次数';
export const CARD_FREEZE_DURATION = '定格总时长';
export const EXPORT_NO_DATA = '暂无会话数据';
export const EXPORT_CANVAS_UNAVAILABLE = 'Canvas 2D 不可用';
export const EXPORT_ERROR_INVALID_DATA = '导出失败：图片数据无效（会话数据未受影响）';
/** 全 0 / 无数据时显示 */
export const DASH = '—';

/** 活跃阈值在 tooltip 里的写法：0s 显示「关闭」 */
export function formatThreshold(value: number): string {
  return value === 0 ? '关闭' : `${value.toFixed(1)}s`;
}

export function exportErrorRetry(msg: string): string {
  return `导出失败：${msg}（可重试，会话数据未受影响）`;
}
export function exportSuccess(fileName: string): string {
  return `会话报告已导出：${fileName}`;
}
export function exportReportFailure(msg: string): string {
  return `导出会话报告失败：${msg}（会话数据未受影响）`;
}
export function reportSessionRange(start: string, end: string): string {
  return `会话时间 ${start} — ${end}`;
}
export function reportFooter(avgLabel: string): string {
  return `最高 / 最低取自 60s 滚动平均序列；${avgLabel} = 总 ${TERM_TOKEN} 数 / 总用时。`;
}

export const STATE_LABEL: Record<SessionState, string> = {
  [STATE.RUNNING]: '运行中',
  [STATE.FROZEN]: '手动定格',
  [STATE.STOPPED]: '已定格',
};

/** 状态栏三件套：前缀 + 速率 + CPM + 计数 */
export function statusBarText(s: LiveSnapshot): string {
  const prefix = s.state === STATE.STOPPED ? '⏸ ' : s.state === STATE.FROZEN ? '❄ ' : '';
  return (
    `${prefix}${formatSpeed(s.speed)} ${speedUnit(s.unitStyle)}` +
    ` · ${formatCpm(s.cpm)} CPM` +
    ` · ${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`
  );
}

/** 状态栏 hover：总用时 / 平均 / 阈值 / 开始时间 / 状态提示 */
export function statusBarTooltip(s: LiveSnapshot): string {
  const lines: string[] = [
    'TypingTPS · 最近 60 秒平均',
    `${formatSpeed(s.speed)} ${speedUnit(s.unitStyle)} · ${formatCpm(s.cpm)} CPM · ${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`,
    `总用时 ${formatDuration(s.totalEffectiveSec)} · 平均 ${formatSpeed(s.avgSpeed)} ${speedUnit(s.unitStyle)}`,
    `活跃阈值 ${formatThreshold(s.activeThreshold)} · 会话开始 ${wallClock(s.startedAtWall)}`,
  ];
  if (s.state === STATE.FROZEN) lines.push('手动定格中 · 新输入或再按快捷键恢复');
  if (s.state === STATE.STOPPED) lines.push('已定格 · 下一次输入自动开启新会话');
  if (!s.tokenizerReady) lines.push(TOKENIZER_UNAVAILABLE + (s.error ? `：${s.error}` : ''));
  if (s.slowMode) lines.push(SLOW_MODE_HINT);
  lines.push(CLICK_TO_OPEN);
  return lines.join('\n');
}

/** 统计卡标签 */
export function cardLabels(style: UnitStyle) {
  return {
    peak: '最高打字速度',
    min: `最低打字速度（0 ${speedUnit(style)} 以上）`,
    avg: `平均 ${speedUnit(style)}`,
    duration: '总用时',
    totalTokens: `总 ${TERM_TOKEN} 数`,
    threshold: '当前活跃阈值',
    thresholdHistory: '活跃阈值变更史',
    sessionRange: '会话时间',
  };
}

/** 曲线图例与轴标签 */
export function legendLabels(style: UnitStyle) {
  return {
    cumulative: `累计 ${TERM_TOKEN}`,
    rolling: '60s 平均',
    yAxis: countUnit(style),
    xAxis: '有效时间 / s',
    freeze: '手动定格段',
    thresholdMark: '阈值变更',
  };
}

/** hover 浮层：只给读数，不解释口径 */
export function hoverText(
  style: UnitStyle,
  tActive: number,
  tokens: number,
  slope: number,
): string {
  return [
    `T=${tActive.toFixed(1)} s`,
    `累计 ${formatCount(tokens)} ${countUnit(style)}`,
    `此刻速度 ${slope >= 0 ? '+' : ''}${slope.toFixed(2)} ${speedUnit(style)}`,
  ].join('\n');
}

/** 导出图统计卡数值 */
export function cardValues(s: LiveSnapshot) {
  return {
    peak: s.peak === null ? DASH : `${formatSpeed(s.peak)} ${speedUnit(s.unitStyle)}`,
    min: s.min === null ? DASH : `${formatSpeed(s.min)} ${speedUnit(s.unitStyle)}`,
    avg: `${formatSpeed(s.avgSpeed)} ${speedUnit(s.unitStyle)}`,
    duration: formatDuration(s.totalEffectiveSec),
    totalTokens: `${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`,
    threshold: formatThreshold(s.activeThreshold),
  };
}

/** 阈值变更史的一行 */
export function thresholdHistoryLine(change: { tActive: number; tWall: string; value: number }): string {
  return `T=${change.tActive.toFixed(1)} s（${change.tWall}）→ ${formatThreshold(change.value)}`;
}

/* ---------------- 设置界面 ---------------- */

export const SETTINGS_TITLE = '设置';
export const SETTINGS_HINT = '改动立即生效，已记录的数据不变。';
export const COMMANDS_TITLE = '操作';
export const NO_EXPORT_FIELDS = '没有勾选统计项，可在「设置」里勾选';

/** 导出统计卡：`formattingIncluded` 只记录开关状态，不统计次数或 token */
export const FORMATTING_STATE_LABEL = '保存时格式化变更';
export function formattingStateLabel(excludeSaveWindow: boolean | undefined): string {
  // 未拿到配置时按默认（排除）显示
  return excludeSaveWindow === false ? '计入' : '已排除';
}
export const CONFIG_SAVED = '设置已保存';
export const CONFIG_REJECTED = '设置值无效，未写入';

export const settingsLabels = {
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
};

/**
 * 设置界面里的命令按钮。
 * 不含 `typingTps.openPanel`：设置区本身就在面板里，点它只会 reveal 当前面板，无实际作用；
 * 打开面板仍由状态栏点击与命令面板承担。
 */
export const commandButtons: ReadonlyArray<{ command: string; label: string }> = [
  { command: CMD.START, label: '开始统计' },
  { command: CMD.STOP, label: '停止并定格' },
  { command: CMD.RESET, label: '重置会话' },
  { command: CMD.EXPORT, label: '导出 PNG' },
  { command: CMD.TOGGLE_FREEZE, label: '手动定格 / 恢复' },
];

/** exportFields 复选框的中文名 */
export const exportFieldLabels: Record<string, string> = {
  [FIELD.PEAK_SPEED]: '最高打字速度',
  [FIELD.MIN_SPEED]: '最低打字速度',
  [FIELD.AVG_TOKEN_PER_SEC]: '平均速度',
  [FIELD.TOTAL_DURATION]: '总用时',
  [FIELD.TOTAL_TOKENS]: '总 token 数',
  [FIELD.ACTIVE_THRESHOLD_HISTORY]: '当前活跃阈值',
  [FIELD.FREEZE_COUNT]: '手动定格次数',
  [FIELD.FREEZE_DURATION]: '定格总时长',
  [FIELD.FORMATTING_INCLUDED]: '保存时格式化变更',
};
