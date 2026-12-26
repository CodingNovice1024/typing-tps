/**
 * 控制流标识符的唯一来源：消息通道、命令 ID、设置键、导出字段键与白名单。
 * 此文件不含任何用户可见文案、不 import 'vscode'，宿主 / Webview / 单测共用。
 * 用户可见文案统一在 src/i18n.ts（中英两套 catalog 由 setLocale 切换，收敛到那一个点）。
 */

/** Webview ↔ 宿主消息 type */
export const MSG = {
  READY: 'ready',
  EXPORT_PNG: 'exportPng',
  EXPORT_FAILED: 'exportFailed',
  SET_CONFIG: 'setConfig',
  RUN_COMMAND: 'runCommand',
  UPDATE: 'update',
  REQUEST_EXPORT: 'requestExport',
  CONFIG_REJECTED: 'configRejected',
} as const;

/** 命令 ID */
export const CMD = {
  OPEN_PANEL: 'typingTps.openPanel',
  START: 'typingTps.start',
  STOP: 'typingTps.stop',
  RESET: 'typingTps.reset',
  EXPORT: 'typingTps.export',
  TOGGLE_FREEZE: 'typingTps.toggleFreeze',
} as const;

/** 会话状态 */
export const STATE = {
  RUNNING: 'running',
  FROZEN: 'frozen',
  STOPPED: 'stopped',
} as const;

/** stopOn 取值 */
export const STOP_ON = {
  ON_SAVE: 'onSave',
  MANUAL: 'manual',
} as const;

/** unitStyle 取值 */
export const UNIT_STYLE = {
  TOKEN: 'token',
  TOK: 'tok',
} as const;

/** language 设置取值 */
export const LANGUAGE = {
  AUTO: 'auto',
  EN: 'en',
  ZH_CN: 'zh-cn',
} as const;

/** 解析后的界面 locale（与 language 的取值不同：auto 会被解析掉） */
export const LOCALE = {
  EN: 'en',
  ZH_CN: 'zh-cn',
} as const;

/** VSCode 配置节名 */
export const CONFIG_SECTION = 'typingTps';

/** 设置键（同时是设置界面 data-key 与写入白名单） */
export const CFG_KEY = {
  ACTIVE_THRESHOLD: 'activeThreshold',
  STOP_ON: 'stopOn',
  EXCLUDE_SAVE_WINDOW: 'excludeSaveWindow',
  EXPORT_FIELDS: 'exportFields',
  UNIT_STYLE: 'unitStyle',
  LANGUAGE: 'language',
} as const;

/** exportFields 字段键（裸名，不随单位设置变化） */
export const FIELD = {
  PEAK_SPEED: 'peakSpeed',
  MIN_SPEED: 'minSpeed',
  AVG_TOKEN_PER_SEC: 'avgTokenPerSec',
  TOTAL_DURATION: 'totalDuration',
  TOTAL_TOKENS: 'totalTokens',
  ACTIVE_THRESHOLD_HISTORY: 'activeThresholdHistory',
  FREEZE_COUNT: 'freezeCount',
  FREEZE_DURATION: 'freezeDuration',
  FORMATTING_INCLUDED: 'formattingIncluded',
} as const;

/** 默认勾选的 6 项 */
export const DEFAULT_EXPORT_FIELDS: readonly string[] = [
  FIELD.PEAK_SPEED,
  FIELD.MIN_SPEED,
  FIELD.AVG_TOKEN_PER_SEC,
  FIELD.TOTAL_DURATION,
  FIELD.TOTAL_TOKENS,
  FIELD.ACTIVE_THRESHOLD_HISTORY,
];

/** 设置界面可勾选的全部字段：默认 6 项 + 3 个可选字段（默认不启用） */
export const EXPORT_FIELD_OPTIONS: readonly string[] = [
  ...DEFAULT_EXPORT_FIELDS,
  FIELD.FREEZE_COUNT,
  FIELD.FREEZE_DURATION,
  FIELD.FORMATTING_INCLUDED,
];

/** 允许由设置界面写入的键，防止 Webview 注入任意配置键 */
export const CONFIG_KEYS: readonly string[] = Object.values(CFG_KEY);
