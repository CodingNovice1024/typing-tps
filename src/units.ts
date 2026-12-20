
/** 速率数值：钳零 + 2 位小数 */
export function formatSpeed(value: number): string {
  return Math.max(0, value).toFixed(2);
}

/** CPM：钳零 + 取整 */
export function formatCpm(value: number): string {
  return String(Math.max(0, Math.round(value)));
}

/** 计数：钳零 + 千分位（固定 en-US，避免环境差异） */
export function formatCount(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

/** 总用时 mm:ss.s */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

/** 墙钟时刻 HH:MM:SS */
export function wallClock(epochMs: number): string {
  const d = new Date(epochMs);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

