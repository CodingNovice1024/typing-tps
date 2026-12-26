/** 全项目共享的纯类型。此文件不得 import 'vscode'，以便 Webview 与单测复用。 */
import { CFG_KEY, LANGUAGE, LOCALE, MSG, STATE, STOP_ON, UNIT_STYLE } from './protocol';

export type SessionState = typeof STATE[keyof typeof STATE];
export type UnitStyle = typeof UNIT_STYLE[keyof typeof UNIT_STYLE];
export type LanguageSetting = typeof LANGUAGE[keyof typeof LANGUAGE];
export type Locale = typeof LOCALE[keyof typeof LOCALE];

/** 一次计入事件对应曲线上的一个点 */
export interface CurvePoint {
  /** 有效时间轴读数（秒） */
  tActive: number;
  /** 墙钟时间戳（epoch ms） */
  tWall: number;
  /** C(t)：累计 token，删字可回落 */
  tokens: number;
  /** Ch(t)：累计 Unicode 码点数，删字可回落 */
  chars: number;
  /** 瞬时斜率，可为负；Δ有效秒为 0 时记 0 */
  slope: number;
  /** 60s 滚动平均速度（token/s），已钳零 */
  rolling60: number;
  /** 60s 滚动平均 CPM，已钳零 */
  rolling60cpm: number;
}

export interface ThresholdChange {
  /** 活跃时间轴位置，导出图标注 T=xx.x s */
  tActive: number;
  /** 墙钟时刻 HH:MM:SS */
  tWall: string;
  /** 变更后的阈值；0 也照实记录 */
  value: number;
}

export interface FreezeSegment {
  startActive: number;
  endActive: number;
  startWall: string;
  endWall: string;
  /** 墙钟时长（秒）。定格期间有效时间轴不推进，故不能由 endActive-startActive 得出 */
  durationSec: number;
}

/** 扩展宿主 → Webview 的一次完整快照 */
export interface LiveSnapshot {
  state: SessionState;
  tokens: number;
  chars: number;
  /** 60s 平均速度，已钳零 */
  speed: number;
  /** 60s 平均 CPM，已钳零 */
  cpm: number;
  /** 总 token / 总用时 */
  avgSpeed: number;
  totalEffectiveSec: number;
  activeThreshold: number;
  unitStyle: UnitStyle;
  points: CurvePoint[];
  thresholdHistory: ThresholdChange[];
  freezeSegments: FreezeSegment[];
  /** 60s 滚动平均序列的最大值；null = 无数据 */
  peak: number | null;
  /** 60s 滚动平均序列中严格 > 0 的最小值；null = 显示 — */
  min: number | null;
  startedAtWall: number;
  finishedAtWall: number | null;
  tokenizerReady: boolean;
  error: string | null;
  /** 净贡献文本过长，已启用自适应 debounce */
  slowMode: boolean;
}

export interface ChangeEventLike {
  rangeOffset: number;
  rangeLength: number;
  text: string;
}

/** 可序列化的设置快照，用于面板设置界面回填 */
export interface ConfigView {
  activeThreshold: number;
  stopOn: typeof STOP_ON[keyof typeof STOP_ON];
  excludeSaveWindow: boolean;
  exportFields: string[];
  unitStyle: UnitStyle;
  language: LanguageSetting;
  /** 由 language 与运行环境解析出的实际界面语言，供 Webview 与导出图切换文案 */
  locale: Locale;
}

export type ConfigKey = typeof CFG_KEY[keyof typeof CFG_KEY];
export type ConfigValue = number | string | boolean | string[];

export type HostToWebview =
  | { type: typeof MSG.UPDATE; snapshot: LiveSnapshot; config: ConfigView }
  | { type: typeof MSG.REQUEST_EXPORT }
  | { type: typeof MSG.CONFIG_REJECTED };

export type WebviewToHost =
  | { type: typeof MSG.READY }
  | { type: typeof MSG.EXPORT_PNG; dataUrl: string }
  | { type: typeof MSG.EXPORT_FAILED; message: string }
  | { type: typeof MSG.SET_CONFIG; key: ConfigKey; value: ConfigValue }
  | { type: typeof MSG.RUN_COMMAND; command: string };
