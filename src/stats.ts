import type { CurvePoint } from './types';

/**
 * 最高 / 最低取自 60s 滚动平均序列（不是瞬时斜率序列）。
 * 最高含粘贴尖峰，不裁切、不 winsorize；
 * 最低 = 严格 > 0 的最小值（停顿、定格、钳零产生的 0 一律排除），全为 0 返回 null → 显示 —。
 */
export function peakAndMin(samples: readonly CurvePoint[]): { peak: number | null; min: number | null } {
  if (samples.length === 0) return { peak: null, min: null };
  let peak = -Infinity;
  let min = Infinity;
  for (const p of samples) {
    if (p.rolling60 > peak) peak = p.rolling60;
    if (p.rolling60 > 0 && p.rolling60 < min) min = p.rolling60;
  }
  return {
    peak: peak === -Infinity ? null : peak,
    min: min === Infinity ? null : min,
  };
}

/** 平均速度 = 最终已打 token 数 / 总用时，天然非负 */
export function averageSpeed(tokens: number, totalEffectiveSec: number): number {
  return totalEffectiveSec > 0 ? Math.max(0, tokens) / totalEffectiveSec : 0;
}

/**
 * 距最后一次计入事件超过当前活跃阈值后，状态栏速度归零、曲线保持不动。
 * 阈值 0（关闭自动剔除）时不归零，避免「一停就清零」与 0s 语义打架。
 */
export function applyIdleTimeout(
  speed: number,
  cpm: number,
  elapsedMs: number,
  activeThreshold: number,
): { speed: number; cpm: number } {
  if (activeThreshold > 0 && elapsedMs > activeThreshold * 1000) {
    return { speed: 0, cpm: 0 };
  }
  return { speed, cpm };
}
