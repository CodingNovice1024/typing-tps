import type {
  ChangeEventLike,
  FreezeSegment,
  LiveSnapshot,
  SessionState,
  ThresholdChange,
  UnitStyle,
} from './types';
import { Timeline } from './timeline';
import { averageSpeed, applyIdleTimeout, peakAndMin } from './stats';
import { wallClock } from './units';
import { STATE } from './protocol';

/** 单个文档中的一段连续「会话贡献文本」，start 为该文档绝对偏移（UTF-16 码元） */
interface Segment {
  start: number;
  text: string;
}

/**
 * 净增量法（单文档坐标系）：维护本次会话在该文档插入且当前仍存在的文本片段。
 * 删除时按位置移除，剩余片段按文档顺序拼接；
 * 撤销 / 重做 / 删字都会让计数回落，打开已有文件的内容一律不计入。
 *
 * 注意：rangeOffset 是「文档内」绝对偏移，不同文档的偏移互不相干。
 * 因此每个文档必须持有独立的 ContributionBuffer，绝不能共用一个坐标系，
 * 否则 A 文件的偏移会去裁剪 B 文件贡献的片段，净贡献文本会串味。
 */
export class ContributionBuffer {
  private segments: Segment[] = [];
  private cachedText: string | null = null;
  private cachedChars = 0;

  applyChange(rangeOffset: number, rangeLength: number, inserted: string): void {
    const o = rangeOffset;
    const d = rangeLength;
    const L = inserted.length;
    const next: Segment[] = [];

    for (const seg of this.segments) {
      const s = seg.start;
      const len = seg.text.length;
      const leftLen = Math.max(0, Math.min(len, o - s));
      const rightFrom = Math.max(0, Math.min(len, o + d - s));
      const left = seg.text.slice(0, leftLen);
      const right = seg.text.slice(rightFrom);
      const leftStart = s;
      const rightStart = Math.max(s, o + d) - d;
      if (left.length > 0) next.push({ start: leftStart, text: left });
      if (right.length > 0) next.push({ start: rightStart, text: right });
    }

    // 插入点之后的片段整体后移
    for (const seg of next) {
      if (seg.start >= o) seg.start += L;
    }
    if (L > 0) next.push({ start: o, text: inserted });

    this.segments = mergeSegments(next);
    this.cachedText = null;
    this.cachedChars = 0;
  }

  /** 剩余片段按文档顺序拼接（BPE 边界重排要求整体重算，不能逐字加减） */
  text(): string {
    if (this.cachedText === null) {
      this.cachedText = this.segments.map((s) => s.text).join('');
    }
    return this.cachedText;
  }

  /** Unicode 码点数：中文 1、emoji 代理对 1、组合字符按码点分别计 */
  charCount(): number {
    const t = this.text();
    if (this.cachedChars === 0 && t !== '') {
      this.cachedChars = Array.from(t).length;
    }
    return this.cachedChars;
  }

  reset(): void {
    this.segments = [];
    this.cachedText = null;
    this.cachedChars = 0;
  }
}

function mergeSegments(input: Segment[]): Segment[] {
  input.sort((a, b) => a.start - b.start);
  const out: Segment[] = [];
  for (const seg of input) {
    const last = out[out.length - 1];
    if (last && last.start + last.text.length >= seg.start) {
      const overlap = Math.max(0, last.start + last.text.length - seg.start);
      last.text += seg.text.slice(overlap);
    } else {
      out.push({ start: seg.start, text: seg.text });
    }
  }
  return out;
}

export class Session {
  readonly startedAtWall: number;
  finishedAtWall: number | null = null;
  state: SessionState = STATE.RUNNING;
  /** 按文档隔离的净贡献缓冲区；Map 保序，拼接顺序为文档首次贡献顺序 */
  readonly contributions = new Map<string, ContributionBuffer>();
  readonly timeline = new Timeline();
  readonly thresholdHistory: ThresholdChange[] = [];
  readonly freezeSegments: FreezeSegment[] = [];

  lastCountedAtWall = 0;
  tokens = 0;
  chars = 0;
  tokenizerReady = true;
  error: string | null = null;
  slowMode = false;

  private pendingWall = 0;
  private deferred = false;
  private cachedText = '';
  private textDirty = true;
  private cachedChars = 0;
  private freezeStart: { active: number; wallMs: number; wallText: string } | null = null;

  constructor(threshold: number, wallMs: number) {
    this.startedAtWall = wallMs;
    this.lastCountedAtWall = wallMs;
    this.pendingWall = wallMs;
    this.thresholdHistory.push({ tActive: 0, tWall: wallClock(wallMs), value: threshold });
  }

  get totalEffectiveSec(): number {
    return this.timeline.totalEffectiveSec;
  }

  /** 每个可计入变更事件立刻调用：心跳不节流，净贡献缓冲区即时更新 */
  recordChange(
    change: ChangeEventLike,
    wallMs: number,
    threshold: number,
    skipDelta: boolean,
    docKey = '',
  ): void {
    this.timeline.advance(wallMs, threshold, skipDelta);
    let buf = this.contributions.get(docKey);
    if (!buf) {
      buf = new ContributionBuffer();
      this.contributions.set(docKey, buf);
    }
    buf.applyChange(change.rangeOffset, change.rangeLength, change.text);
    this.textDirty = true;
    this.chars = this.charCount();
    this.pendingWall = wallMs;
    this.lastCountedAtWall = wallMs;
  }

  /** 整体重分词完成后回填：产生曲线点 */
  commit(tokenCount: number): void {
    this.tokens = tokenCount;
    this.deferred = false;
    this.timeline.pushPoint(this.pendingWall, tokenCount, this.chars);
  }

  /**
   * 重分词失败 / 分词器未就绪：保持上一次 token 数、**不产生曲线点**。
   * 时间轴仍由 recordChange 继续推进，净贡献文本留在缓冲区里；
   * 恢复后下一次 commit 一次性补算，曲线不会留下水平平台，也不丢数据。
   */
  hold(): void {
    this.deferred = true;
  }

  /** 是否有一次重分词被推迟（供面板 / 自测观察降级状态） */
  get hasDeferredCommit(): boolean {
    return this.deferred;
  }

  /** 当前会话净贡献文本：各文档片段按首次贡献顺序拼接，供整体 encode */
  get text(): string {
    if (this.textDirty) {
      let out = '';
      for (const buf of this.contributions.values()) out += buf.text();
      this.cachedText = out;
      this.cachedChars = Array.from(out).length;
      this.textDirty = false;
    }
    return this.cachedText;
  }

  /** Unicode 码点数（中文 1、emoji 代理对 1、组合字符按码点分别计） */
  charCount(): number {
    if (this.textDirty) void this.text; // 触发重算
    return this.cachedChars;
  }

  /**
   * 下一次可能因停顿钳零而需要刷新的墙钟时刻；null = 无需定时刷新。
   * 必须与 applyIdleTimeout 同口径：钳零只作用于快照、不写回采样序列，
   * 若已经钳零仍返回一个已过期的边界，会退化成每 16ms 一次的全量刷新空转。
   */
  nextIdleBoundaryMs(threshold: number, nowWallMs: number): number | null {
    if (this.state !== STATE.RUNNING || threshold <= 0) return null;
    const cur = this.timeline.current();
    const shown = applyIdleTimeout(cur.speed, cur.cpm, nowWallMs - this.lastCountedAtWall, threshold);
    if (shown.speed <= 0 && shown.cpm <= 0) return null;
    return this.lastCountedAtWall + threshold * 1000 + 20;
  }

  addThresholdChange(value: number, wallMs: number): void {
    this.thresholdHistory.push({
      tActive: this.timeline.totalEffectiveSec,
      tWall: wallClock(wallMs),
      value,
    });
  }

  startFreeze(wallMs: number): void {
    this.state = STATE.FROZEN;
    this.freezeStart = {
      active: this.timeline.totalEffectiveSec,
      wallMs,
      wallText: wallClock(wallMs),
    };
  }

  endFreeze(wallMs: number): void {
    if (this.freezeStart) {
      this.freezeSegments.push({
        startActive: this.freezeStart.active,
        endActive: this.timeline.totalEffectiveSec,
        startWall: this.freezeStart.wallText,
        endWall: wallClock(wallMs),
        durationSec: Math.max(0, (wallMs - this.freezeStart.wallMs) / 1000),
      });
      this.freezeStart = null;
    }
    // 定格时长一律不计入总用时，优先级高于 0s「关闭剔除」；
    // 把心跳基线移到恢复时刻，避免下一次 advance 把整段定格当成 Δt 累加。
    this.timeline.markGap(wallMs);
    this.state = STATE.RUNNING;
  }

  stop(wallMs: number): void {
    if (this.freezeStart) this.endFreeze(wallMs);
    this.state = STATE.STOPPED;
    this.finishedAtWall = wallMs;
  }

  snapshot(
    unitStyle: UnitStyle,
    activeThreshold: number,
    nowWallMs: number,
  ): LiveSnapshot {
    const cur = this.timeline.current();
    const idle = nowWallMs - this.lastCountedAtWall;
    const { speed, cpm } = applyIdleTimeout(cur.speed, cur.cpm, idle, activeThreshold);
    const { peak, min } = peakAndMin(this.timeline.getSamples());
    return {
      state: this.state,
      tokens: this.tokens,
      chars: this.chars,
      speed,
      cpm,
      avgSpeed: averageSpeed(this.tokens, this.totalEffectiveSec),
      totalEffectiveSec: this.totalEffectiveSec,
      activeThreshold,
      unitStyle,
      points: this.timeline.getDrawPoints(),
      thresholdHistory: this.thresholdHistory.slice(),
      freezeSegments: this.freezeSegments.slice(),
      peak,
      min,
      startedAtWall: this.startedAtWall,
      finishedAtWall: this.finishedAtWall,
      tokenizerReady: this.tokenizerReady,
      error: this.error,
      slowMode: this.slowMode,
    };
  }
}
