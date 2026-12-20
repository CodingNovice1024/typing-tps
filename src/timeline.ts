import type { CurvePoint } from './types';

/**
 * 唯一时间轴：累计有效时间。
 * 阈值 > 0 时为剔除停顿后的累计活跃秒数；阈值 0 时为墙钟首末间隔（所有间隔都累加）。
 * 曲线横轴即这条轴，停顿不产生点、不推进横轴。
 */
export class Timeline {
  private samples: CurvePoint[] = [];
  totalEffectiveSec = 0;
  private lastWall: number | null = null;
  /** 合并窗口的斜率起点 */
  private slopeBaseTokens = 0;
  private slopeBaseChars = 0;
  private slopeBaseActive = 0;

  /** 每个可计入变更事件立刻调用（心跳不节流）。返回本次累加的有效秒数。 */
  advance(wallMs: number, threshold: number, skipDelta: boolean): number {
    let delta = 0;
    if (!skipDelta && this.lastWall !== null) {
      const dt = Math.max(0, (wallMs - this.lastWall) / 1000);
      if (threshold === 0) {
        delta = dt; // 0s：关闭自动剔除，一个间隔都不丢
      } else if (dt <= threshold) {
        delta = dt; // 整段累加
      } else {
        delta = 0; // 整段不计，不是只扣超出部分
      }
    }
    this.lastWall = wallMs;
    this.totalEffectiveSec += delta;
    return delta;
  }

  get lastWallMs(): number | null {
    return this.lastWall;
  }

  /**
   * 标记一段"不计入时间轴"的空档结束（如手动定格恢复）。
   * 把心跳基线移到 wallMs，但不推进 totalEffectiveSec：
   * 下次 advance 的 Δt 从恢复时刻算起，定格时长一律不计入总用时
   * （优先级高于 threshold=0 的"关闭剔除"）。
   */
  markGap(wallMs: number): void {
    this.lastWall = wallMs;
  }



  /** 重分词完成后打一个曲线点；同一 250ms 墙钟窗口内合并为末值 */
  pushPoint(wallMs: number, tokens: number, chars: number): CurvePoint {
    const dt = this.totalEffectiveSec - this.slopeBaseActive;
    const slope = dt > 0 ? (tokens - this.slopeBaseTokens) / dt : 0;

    // ① 首尾快照：max(0, C(t) - C(t-60)) / min(60, T_active)
    const winSec = Math.min(60, this.totalEffectiveSec);
    const cStart = this.valueAt(this.totalEffectiveSec - 60, 'tokens');
    const chStart = this.valueAt(this.totalEffectiveSec - 60, 'chars');
    const rolling60 = winSec > 0 ? Math.max(0, tokens - cStart) / winSec : 0;
    const rolling60cpm = winSec > 0 ? (60 * Math.max(0, chars - chStart)) / winSec : 0;

    const point: CurvePoint = {
      tActive: this.totalEffectiveSec,
      tWall: wallMs,
      tokens,
      chars,
      slope,
      rolling60,
      rolling60cpm,
    };

    const last = this.samples[this.samples.length - 1];
    const merge = last !== undefined && wallMs - last.tWall >= 0 && wallMs - last.tWall < 250;
    if (merge) {
      this.samples[this.samples.length - 1] = point; // 合并为末值，斜率起点不变
    } else {
      this.samples.push(point);
      this.slopeBaseTokens = tokens;
      this.slopeBaseChars = chars;
      this.slopeBaseActive = this.totalEffectiveSec;
    }
    return point;
  }

  /** 找 tActive <= target 的最后一个采样值；会话不足 60 秒时返回 0（会话起点 token/字符均为 0） */
  private valueAt(target: number, field: 'tokens' | 'chars'): number {
    if (target <= 0 || this.samples.length === 0) return 0;
    let lo = 0;
    let hi = this.samples.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].tActive <= target) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found < 0 ? 0 : this.samples[found][field];
  }

  /** 完整采样序列，用于最高/最低统计（不受绘图点上限影响） */
  getSamples(): readonly CurvePoint[] {
    return this.samples;
  }

  /** 当前 60s 平均速度与 CPM（已钳零） */
  current(): { speed: number; cpm: number } {
    const last = this.samples[this.samples.length - 1];
    return last ? { speed: last.rolling60, cpm: last.rolling60cpm } : { speed: 0, cpm: 0 };
  }

  /** 绘图点：上限 2000，抽稀但保留所有拐点与回落点 */
  getDrawPoints(limit = 2000): CurvePoint[] {
    const n = this.samples.length;
    if (n <= limit) return this.samples.slice();

    const keep = new Set<number>([0, n - 1]);
    for (let i = 1; i < n; i++) {
      const prev = this.samples[i - 1];
      const cur = this.samples[i];
      if (
        cur.tokens < prev.tokens || // 回落点
        (prev.slope > 0 && cur.slope <= 0) ||
        (prev.slope <= 0 && cur.slope > 0)
      ) {
        keep.add(i);
        // 同时保留拐点前一点，避免抽稀后台阶形状失真
        if (i > 0) keep.add(i - 1);
      }
    }

    const need = limit - keep.size;
    if (need > 0) {
      const step = n / need;
      for (let k = 0; k < need; k++) keep.add(Math.min(n - 1, Math.floor(k * step)));
    }

    let sorted = Array.from(keep).sort((a, b) => a - b);
    if (sorted.length > limit) {
      // 极端情况：拐点太多，保留前段 + 必留最后一点
      sorted = sorted.slice(0, limit - 1).concat(n - 1);
    }
    return sorted.map((i) => this.samples[i]);
  }

  reset(): void {
    this.samples = [];
    this.totalEffectiveSec = 0;
    this.lastWall = null;
    this.slopeBaseTokens = 0;
    this.slopeBaseChars = 0;
    this.slopeBaseActive = 0;
  }
}
