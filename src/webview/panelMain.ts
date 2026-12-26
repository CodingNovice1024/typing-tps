import type { ConfigKey, ConfigView, CurvePoint, HostToWebview, LiveSnapshot, WebviewToHost } from '../types';
import {
  L,
  setLocale,
  formattingStateLabel,
  commandButtons,
  exportFieldLabels,
  languageOptions,
  cardLabels,
  cardValues,
  legendLabels,
  hoverText,
  thresholdHistoryLine,
  reportSessionRange,
  reportFooter,
} from '../i18n';
import { formatCount, formatDuration, formatSpeed, wallClock } from '../units';
import { CFG_KEY, EXPORT_FIELD_OPTIONS, FIELD, LOCALE, MSG } from '../protocol';
import type { Locale } from '../types';

declare function acquireVsCodeApi(): { postMessage(m: WebviewToHost): void };
const vscode = acquireVsCodeApi();

const els = {
  panelTitle: document.getElementById('panel-title') as HTMLElement,
  state: document.getElementById('state') as HTMLElement,
  sub: document.getElementById('sub') as HTMLElement,
  err: document.getElementById('err') as HTMLElement,
  cards: document.getElementById('cards') as HTMLElement,
  canvas: document.getElementById('chart') as HTMLCanvasElement,
  tip: document.getElementById('tip') as HTMLElement,
  legend: document.getElementById('legend') as HTMLElement,
  notice: document.getElementById('notice') as HTMLElement,
  hist: document.getElementById('hist') as HTMLElement,
  settingsTitle: document.getElementById('settings-title') as HTMLElement,
  settingsHint: document.getElementById('settings-hint') as HTMLElement,
  settingsForm: document.getElementById('settings-form') as HTMLElement,
  commandsTitle: document.getElementById('commands-title') as HTMLElement,
  commandButtons: document.getElementById('command-buttons') as HTMLElement,
  settingsMsg: document.getElementById('settings-msg') as HTMLElement,
};

let snapshot: LiveSnapshot | null = null;
let config: ConfigView | null = null;
let fields: string[] = [];
let lastConfigKey = '';
let autoFollow = true;
/** 缩放/平移后视图是否贴着数据末端：是则随实时数据推进，仍是"实时"视图 */
let followEnd = true;
let viewStart = 0;
let viewEnd = 1;
let dragActive = false;
let dragX = 0;
let dragStart = 0;
let dragEnd = 0;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string),
  );
}

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function palette() {
  const sub = getComputedStyle(els.sub);
  const box = document.querySelector('.chartbox') as HTMLElement | null;
  const boxStyle = box ? getComputedStyle(box) : null;
  return {
    fg: getComputedStyle(document.body).color || '#cccccc',
    bg: getComputedStyle(document.body).backgroundColor || '#1e1e1e',
    panel: boxStyle?.backgroundColor || '#252526',
    border: boxStyle?.borderColor || '#3c3c3c',
    muted: sub.color || '#8b8b8b',
    accent: cssVar('--vscode-charts-blue', '#4aa3ff'),
    warn: cssVar('--vscode-charts-orange', '#f0a030'),
    freeze: cssVar('--vscode-charts-purple', '#a678e2'),
  };
}

/* ---------------- 统计卡与信息区 ---------------- */

/** 各文档定格段的墙钟总时长（活跃轴上定格不推进，不能用 endActive-startActive） */
function freezeWallDuration(s: LiveSnapshot): number {
  return s.freezeSegments.reduce((a, f) => a + Math.max(0, f.durationSec ?? 0), 0);
}

/** 统计卡目录：面板与导出 PNG 共用一份，键来自 protocol，文案来自 i18n */
function cardCatalog(s: LiveSnapshot): Record<string, { k: string; v: string }> {
  const labels = cardLabels(s.unitStyle);
  const values = cardValues(s);
  return {
    [FIELD.PEAK_SPEED]: { k: labels.peak, v: values.peak },
    [FIELD.MIN_SPEED]: { k: labels.min, v: values.min },
    [FIELD.AVG_TOKEN_PER_SEC]: { k: labels.avg, v: values.avg },
    [FIELD.TOTAL_DURATION]: { k: labels.duration, v: values.duration },
    [FIELD.TOTAL_TOKENS]: { k: labels.totalTokens, v: values.totalTokens },
    [FIELD.ACTIVE_THRESHOLD_HISTORY]: { k: labels.threshold, v: values.threshold },
    [FIELD.FREEZE_COUNT]: { k: L().cardFreezeCount, v: String(s.freezeSegments.length) },
    [FIELD.FREEZE_DURATION]: { k: L().cardFreezeDuration, v: formatDuration(freezeWallDuration(s)) },
    // 只记录导出那一刻的开关状态，不统计次数 / token、不影响时间轴与曲线
    [FIELD.FORMATTING_INCLUDED]: { k: L().formattingStateLabel, v: formattingStateLabel(config?.excludeSaveWindow) },
  };
}

function renderCards(s: LiveSnapshot): void {
  const map = cardCatalog(s);
  // 空数组是用户的合法配置：不回落默认 6 项，给出明确提示
  const cards = fields.filter((f) => map[f])
    .map((f) => `<div class="card"><div class="k">${esc(map[f].k)}</div><div class="v">${esc(map[f].v)}</div></div>`);
  els.cards.innerHTML = cards.length > 0
    ? cards.join('')
    : `<div class="card"><div class="k">${esc(L().noExportFields)}</div></div>`;
}

function renderMeta(s: LiveSnapshot): void {
  els.state.textContent = L().stateLabel[s.state];
  const labels = cardLabels(s.unitStyle);
  const legend = legendLabels(s.unitStyle);
  const p = palette();

  // 曲线不再标注手动定格段；定格信息仍可通过 exportFields 预留字段进入统计卡
  els.legend.innerHTML =
    `<span><i style="background:${p.accent}"></i>${esc(legend.cumulative)}</span>` +
    `<span><i style="background:${p.warn}"></i>${esc(legend.rolling)}</span>` +
    `<span><i style="background:${p.muted}"></i>${esc(legend.thresholdMark)}</span>`;

  els.hist.innerHTML =
    `<b>${esc(labels.thresholdHistory)}</b><br>` +
    s.thresholdHistory.map((c) => esc(thresholdHistoryLine(c))).join('<br>') +
    `<br><b>${esc(labels.sessionRange)}</b> <span id="session-range"></span>`;
  updateSessionRange();

  if (!s.tokenizerReady) {
    els.err.style.display = 'block';
    els.err.textContent = L().tokenizerUnavailable + (s.error ? `${L().reasonSeparator}${s.error}` : '');
  } else {
    els.err.style.display = 'none';
  }
  if (s.slowMode) {
    els.notice.style.display = 'block';
    els.notice.textContent = L().slowModeHint;
  } else {
    els.notice.style.display = 'none';
  }
}

/** 会话范围结束时间每秒变一次；Webview 本地 O(1) 更新，不惊动宿主全量刷新管线 */
function updateSessionRange(): void {
  if (!snapshot) return;
  const el = document.getElementById('session-range');
  if (!el) return;
  const end = snapshot.finishedAtWall ?? Date.now();
  el.textContent = `${wallClock(snapshot.startedAtWall)} — ${wallClock(end)}`;
}
window.setInterval(updateSessionRange, 1000);

/* ---------------- 设置界面 ---------------- */

function showSettingsMsg(text: string, isError = false): void {
  els.settingsMsg.textContent = text;
  els.settingsMsg.style.color = isError
    ? 'var(--vscode-errorForeground, #f44)'
    : 'var(--muted)';
  window.setTimeout(() => {
    if (els.settingsMsg.textContent === text) els.settingsMsg.textContent = '';
  }, 2500);
}

function buildSettingsUi(): void {
  const W = L().settingsLabels;
  els.settingsTitle.textContent = L().settingsTitle;
  els.settingsHint.textContent = L().settingsHint;
  els.commandsTitle.textContent = L().commandsTitle;

  els.settingsForm.innerHTML = `
    <div class="field">
      <label for="cfg-${CFG_KEY.ACTIVE_THRESHOLD}">${esc(W[CFG_KEY.ACTIVE_THRESHOLD])}</label>
      <div>
        <input id="cfg-${CFG_KEY.ACTIVE_THRESHOLD}" data-key="${CFG_KEY.ACTIVE_THRESHOLD}" type="number" min="0" max="60" step="0.1" />
        <div class="hintline">${esc(W.activeThresholdHint)}</div>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.STOP_ON}">${esc(W[CFG_KEY.STOP_ON])}</label>
      <div>
        <select id="cfg-${CFG_KEY.STOP_ON}" data-key="${CFG_KEY.STOP_ON}">
          <option value="onSave">${esc(W.stopOnOnSave)}</option>
          <option value="manual">${esc(W.stopOnManual)}</option>
        </select>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.EXCLUDE_SAVE_WINDOW}">${esc(W[CFG_KEY.EXCLUDE_SAVE_WINDOW])}</label>
      <div>
        <label class="checkline"><input id="cfg-${CFG_KEY.EXCLUDE_SAVE_WINDOW}" data-key="${CFG_KEY.EXCLUDE_SAVE_WINDOW}" type="checkbox" />${esc(W[CFG_KEY.EXCLUDE_SAVE_WINDOW])}</label>
        <div class="hintline">${esc(W.excludeSaveWindowHint)}</div>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.UNIT_STYLE}">${esc(W[CFG_KEY.UNIT_STYLE])}</label>
      <div>
        <select id="cfg-${CFG_KEY.UNIT_STYLE}" data-key="${CFG_KEY.UNIT_STYLE}">
          <option value="token">${esc(W.unitToken)}</option>
          <option value="tok">${esc(W.unitTok)}</option>
        </select>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.LANGUAGE}">${esc(W[CFG_KEY.LANGUAGE])}</label>
      <div>
        <select id="cfg-${CFG_KEY.LANGUAGE}" data-key="${CFG_KEY.LANGUAGE}">
          ${languageOptions().map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
        </select>
        <div class="hintline">${esc(W.languageHint)}</div>
      </div>
    </div>
    <div class="field">
      <label>${esc(W[CFG_KEY.EXPORT_FIELDS])}</label>
      <div>
        <div class="checkgrid">${EXPORT_FIELD_OPTIONS.map(
          (f) =>
            `<label class="checkline"><input type="checkbox" data-field="${esc(f)}" />${esc(exportFieldLabels()[f] ?? f)}</label>`,
        ).join('')}</div>
        <div class="hintline">${esc(W.exportFieldsHint)}</div>
      </div>
    </div>`;

  els.commandButtons.innerHTML = commandButtons()
    .map((b) => `<button type="button" data-command="${esc(b.command)}">${esc(b.label)}</button>`)
    .join('');

  // 单项设置：change 时立即写入用户设置
  els.settingsForm
    .querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')
    .forEach((el) => {
      el.addEventListener('change', () => {
        const key = el.dataset.key as ConfigKey;
        let value: number | string | boolean;
        if (el instanceof HTMLInputElement && el.type === 'checkbox') value = el.checked;
        else if (el instanceof HTMLInputElement && el.type === 'number') value = el.valueAsNumber;
        else value = el.value;
        vscode.postMessage({ type: MSG.SET_CONFIG, key, value });
      });
    });

  // 导出字段：任一变化即整体提交
  els.settingsForm.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((box) => {
    box.addEventListener('change', () => {
      const chosen = Array.from(
        els.settingsForm.querySelectorAll<HTMLInputElement>('input[data-field]:checked'),
      ).map((b) => b.dataset.field as string);
      vscode.postMessage({ type: MSG.SET_CONFIG, key: CFG_KEY.EXPORT_FIELDS, value: chosen });
    });
  });

  // 命令按钮
  els.commandButtons.querySelectorAll<HTMLButtonElement>('button[data-command]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const command = btn.dataset.command;
      if (command) vscode.postMessage({ type: MSG.RUN_COMMAND, command });
    });
  });
}

/** 用宿主的最新配置回填表单；不打断正在编辑的控件 */
function syncSettingsForm(c: ConfigView): void {
  const inputs = els.settingsForm.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]');
  inputs.forEach((el) => {
    if (document.activeElement === el) return;
    const key = el.dataset.key;
    if (key === CFG_KEY.ACTIVE_THRESHOLD && el instanceof HTMLInputElement) {
      el.value = String(c.activeThreshold);
    } else if (key === CFG_KEY.STOP_ON && el instanceof HTMLSelectElement) {
      el.value = c.stopOn;
    } else if (key === CFG_KEY.EXCLUDE_SAVE_WINDOW && el instanceof HTMLInputElement) {
      el.checked = c.excludeSaveWindow;
    } else if (key === CFG_KEY.UNIT_STYLE && el instanceof HTMLSelectElement) {
      el.value = c.unitStyle;
    } else if (key === CFG_KEY.LANGUAGE && el instanceof HTMLSelectElement) {
      el.value = c.language;
    }
  });
  els.settingsForm.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((box) => {
    if (document.activeElement === box) return;
    box.checked = c.exportFields.includes(box.dataset.field ?? '');
  });
}

/* ---------------- 界面语言 ---------------- */

/** Webview 侧当前语言；与宿主 config.locale 不一致时重建全部静态文案与设置表单 */
let webviewLocale: Locale | null = null;

function applyLocale(next: Locale): void {
  const locale = next === LOCALE.ZH_CN ? LOCALE.ZH_CN : LOCALE.EN;
  setLocale(locale);
  webviewLocale = locale;
  document.documentElement.lang = L().localeTag;
  document.title = L().panelTitle;
  els.panelTitle.textContent = L().panelTitle;
  els.sub.textContent = L().panelSubtitle;
  // 切换语言时清掉旧语言残留的 hover 浮层与设置提示，避免下次显示前出现旧文案
  els.tip.textContent = '';
  els.tip.style.display = 'none';
  els.settingsMsg.textContent = '';
  buildSettingsUi(); // 表单、按钮、hint 与选项文字都按新语言重建
}

/* ---------------- 曲线绘制 ---------------- */

interface Rect { x: number; y: number; w: number; h: number; }

/**
 * 绘图区几何的唯一来源：绘制、hover 反解、滚轮锚点、拖拽位移都必须用它，
 * 不能用整个 canvas 宽度，否则左侧刻度区 / 右侧轴刻度区会被误当成曲线坐标。
 */
function plotGeometry(rect: Rect, withLegendBox = false): Rect {
  const padL = 58;
  const padR = 54;
  const padT = withLegendBox ? 46 : 14;
  const padB = 28;
  return {
    x: rect.x + padL,
    y: rect.y + padT,
    w: Math.max(1, rect.w - padL - padR),
    h: Math.max(1, rect.h - padT - padB),
  };
}

function chartRange(s: LiveSnapshot): { start: number; end: number } {
  const total = Math.max(1, s.totalEffectiveSec);
  if (autoFollow) return { start: 0, end: total * 1.02 };
  return { start: viewStart, end: viewEnd };
}

/** 视图是否贴着当前数据末端 */
function atEnd(total: number, span: number): boolean {
  return Math.abs(viewEnd - total) <= Math.max(0.5, span * 0.02);
}

/**
 * 视图已覆盖整段（x 轴显示 T=0.0 → 最新 s）时，回到整段自动跟随。
 * 否则保持缩放跨度、只贴着末端滚动，随着新数据进来 x 轴起点会慢慢右移，
 * 用户看到的就不再是「缩到最小」的整段视图。
 */
function syncAutoFollowOnFullRange(total: number): void {
  const span = viewEnd - viewStart;
  const eps = Math.max(0.5, span * 0.02);
  if (viewStart <= eps && viewEnd >= total - eps) {
    autoFollow = true;
    followEnd = true;
    viewStart = 0;
    viewEnd = total;
  }
}

/**
 * 每次宿主推送新快照时调整视图：
 * - 自动跟随：整段显示；
 * - 缩放/平移后若贴着末端，保持跨度随实时数据向右推进（缩放视图仍是实时视图）；
 * - 平移到历史区时视图固定，但每次仍重绘，视野内的曲线照常更新。
 */
function advanceView(s: LiveSnapshot): void {
  const total = Math.max(1, s.totalEffectiveSec) * 1.02;
  syncAutoFollowOnFullRange(total); // 缩到最小（整段）即回到自动跟随
  if (autoFollow) {
    viewStart = 0;
    viewEnd = total;
    followEnd = true;
    return;
  }
  const span = Math.max(1, viewEnd - viewStart);
  if (followEnd) {
    viewEnd = total;
    viewStart = viewEnd - span;
    if (viewStart < 0) { viewStart = 0; viewEnd = span; }
  } else {
    clampView();
  }
}

function drawChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  s: LiveSnapshot,
  forExport: boolean,
  withLegendBox = false,
): void {
  const p = palette();
  const pts = s.points;
  const { start, end } = forExport ? { start: 0, end: Math.max(1, s.totalEffectiveSec) * 1.02 } : chartRange(s);
  const span = Math.max(0.001, end - start);

  ctx.save();
  ctx.fillStyle = p.panel;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  const plot = plotGeometry(rect, withLegendBox);
  const padL = 58; // 图例条与坐标刻度共用左侧内边距

  // 导出图专用图例条：与主曲线、细线、阈值竖线一一对应（不含手动定格段）
  if (withLegendBox) {
    const legend = legendLabels(s.unitStyle);
    const items = [
      { color: p.accent, text: L().legendLeftAxis(legend.cumulative) },
      { color: p.warn, text: L().legendRightAxis(legend.rolling) },
      { color: p.muted, text: legend.thresholdMark },
    ];
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    let x = rect.x + padL + 8;
    const y = rect.y + 18;
    for (const it of items) {
      ctx.fillStyle = it.color;
      ctx.fillRect(x, y - 6, 18, 3);
      ctx.fillStyle = p.muted;
      ctx.fillText(it.text, x + 24, y);
      x += 24 + ctx.measureText(it.text).width + 32;
    }
  }
  const visible = pts.filter((q) => q.tActive >= start - span * 0.02 && q.tActive <= end + span * 0.02);
  const ref = visible.length ? visible : pts;
  const maxTokens = Math.max(1, ...ref.map((q) => q.tokens), s.tokens);
  const maxSpeed = Math.max(1, ...ref.map((q) => q.rolling60), 1);
  const yTop = maxTokens * 1.08;
  const sTop = maxSpeed * 1.15;

  const X = (t: number) => plot.x + ((t - start) / span) * plot.w;
  const Y = (v: number) => plot.y + plot.h - (v / yTop) * plot.h;
  const YS = (v: number) => plot.y + plot.h - (v / sTop) * plot.h;

  // 网格与左右轴刻度
  ctx.font = '11px sans-serif';
  ctx.lineWidth = 1;
  ctx.strokeStyle = p.border;
  ctx.fillStyle = p.muted;
  for (let i = 0; i <= 4; i++) {
    const yy = plot.y + (i / 4) * plot.h;
    ctx.beginPath();
    ctx.moveTo(plot.x, yy);
    ctx.lineTo(plot.x + plot.w, yy);
    ctx.stroke();
    const tv = yTop * (1 - i / 4);
    const sv = sTop * (1 - i / 4);
    ctx.textAlign = 'right';
    ctx.fillText(formatCount(Math.round(tv)), plot.x - 6, yy + 4);
    ctx.textAlign = 'left';
    ctx.fillText(formatSpeed(sv), plot.x + plot.w + 6, yy + 4);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = p.muted;
  const legend = legendLabels(s.unitStyle);
  ctx.fillText(`${legend.xAxis}  (T=${start.toFixed(1)} → ${end.toFixed(1)} s)`, plot.x + plot.w / 2, rect.y + rect.h - 8);
  ctx.save();
  ctx.translate(rect.x + 14, plot.y + plot.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(legend.yAxis, 0, 0);
  ctx.restore();

  if (pts.length === 0) {
    ctx.fillStyle = p.muted;
    ctx.textAlign = 'center';
    ctx.fillText(L().waitingForInput, plot.x + plot.w / 2, plot.y + plot.h / 2);
    ctx.restore();
    return;
  }

  // 曲线一律裁剪到绘图区：缩放/平移后视野外的点不能画到轴刻度、padding 区或图外
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();

  // 阈值变更竖线
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = p.muted;
  for (const c of s.thresholdHistory) {
    if (c.tActive < start || c.tActive > end) continue;
    const xx = X(c.tActive);
    ctx.beginPath();
    ctx.moveTo(xx, plot.y);
    ctx.lineTo(xx, plot.y + plot.h);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 主曲线：累计 token（含回落，斜率可为负）
  ctx.beginPath();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = forExport ? 2.4 : 1.8;
  pts.forEach((q, i) => {
    const xx = X(q.tActive);
    const yy = Y(q.tokens);
    if (i === 0) ctx.moveTo(xx, yy);
    else ctx.lineTo(xx, yy);
  });
  ctx.stroke();

  // 60s 平均细线（右轴，同源序列）
  ctx.beginPath();
  ctx.strokeStyle = p.warn;
  ctx.lineWidth = forExport ? 1.6 : 1.2;
  ctx.globalAlpha = 0.9;
  pts.forEach((q, i) => {
    const xx = X(q.tActive);
    const yy = YS(q.rolling60);
    if (i === 0) ctx.moveTo(xx, yy);
    else ctx.lineTo(xx, yy);
  });
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.restore(); // 解除绘图区裁剪
  ctx.restore(); // 恢复函数入口的 save
}

function redraw(): void {
  if (!snapshot) return;
  const canvas = els.canvas;
  const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const w = canvas.clientWidth || 800;
  const h = canvas.clientHeight || 300;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  drawChart(ctx, { x: 0, y: 0, w, h }, snapshot, false);
}

/* ---------------- 导出 PNG ---------------- */

function renderExportPng(): string {
  const s = snapshot;
  if (!s) throw new Error(L().exportNoData);
  const W = 1400;
  const DPR = 2;

  // 先算统计卡与阈值变更史占用，再定画布高度：避免历史行数多或勾选 8 张卡时撞页脚/被裁
  const labels = cardLabels(s.unitStyle);
  // 与面板共用一份统计卡目录；空数组是合法配置：不回落默认 6 项
  const catalog = cardCatalog(s);
  const cards = fields.filter((f) => catalog[f]).map((f) => catalog[f]);
  const cols = Math.min(3, Math.max(1, cards.length));
  const cw = (W - 96 - (cols - 1) * 14) / cols;
  const ch = 76;
  const top = 638;
  const rows = Math.max(1, Math.ceil(cards.length / cols)); // 空字段时预留提示行
  const histTop = top + rows * (ch + 12) + 22;
  const histLines = s.thresholdHistory.length;
  // 历史最后一行与页脚之间留 60px 安全间距；页脚基线距画布底 28px
  const footerY = Math.max(952, histTop + 26 + Math.max(0, histLines - 1) * 22 + 60);
  const H = footerY + 28;

  const canvas = document.createElement('canvas');
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(L().exportCanvasUnavailable);
  ctx.scale(DPR, DPR);

  const p = palette();
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);

  // 页眉
  ctx.fillStyle = p.fg;
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(L().reportTitle, 48, 56);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = p.muted;
  const endWall = s.finishedAtWall ? wallClock(s.finishedAtWall) : wallClock(Date.now());
  ctx.fillText(reportSessionRange(wallClock(s.startedAtWall), endWall), 48, 86);

  // 完整曲线（含图例条）
  drawChart(ctx, { x: 48, y: 112, w: W - 96, h: 500 }, s, true, true);

  // 统计卡
  if (cards.length === 0) {
    ctx.fillStyle = p.muted;
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(L().noExportFields, 48, top + 24);
  }
  cards.forEach((c, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 48 + col * (cw + 14);
    const y = top + row * (ch + 12);
    ctx.fillStyle = p.panel;
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeRect(x, y, cw, ch);
    ctx.fillStyle = p.muted;
    ctx.font = '14px sans-serif';
    ctx.fillText(c.k, x + 16, y + 28);
    ctx.fillStyle = p.fg;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(c.v, x + 16, y + 60);
  });

  // 阈值变更史
  ctx.fillStyle = p.fg;
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(labels.thresholdHistory, 48, histTop);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = p.muted;
  s.thresholdHistory.forEach((c, i) => {
    ctx.fillText(thresholdHistoryLine(c), 64, histTop + 26 + i * 22);
  });

  // 图例说明
  ctx.font = '13px sans-serif';
  ctx.fillStyle = p.muted;
  ctx.fillText(
    reportFooter(labels.avg),
    48,
    footerY,
  );

  return canvas.toDataURL('image/png');
}

/* ---------------- 交互 ---------------- */

function nearestPoint(s: LiveSnapshot, t: number): CurvePoint | null {
  const pts = s.points;
  if (!pts.length) return null;
  let best = pts[0];
  let bd = Math.abs(best.tActive - t);
  for (const q of pts) {
    const d = Math.abs(q.tActive - t);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/** canvas 坐标系中的绘图区（与 drawChart 用同一套 pad） */
function interactionPlot(rect: DOMRect): Rect {
  return plotGeometry({ x: 0, y: 0, w: rect.width, h: rect.height });
}

/** 指针 x（clientX）→ 有效时间轴读数，按绘图区而非整张 canvas 换算 */
function timeAtClientX(clientX: number, rect: DOMRect, start: number, end: number): number {
  const plot = interactionPlot(rect);
  const px = clientX - rect.left - plot.x;
  return start + (px / plot.w) * (end - start);
}

els.canvas.addEventListener('mousemove', (e: MouseEvent) => {
  if (!snapshot) return;
  const rect = els.canvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const plot = interactionPlot(rect);
  if (dragActive) {
    const { start, end } = chartRange(snapshot);
    const span = end - start;
    const dt = ((dragX - e.clientX) / plot.w) * span;
    viewStart = dragStart + dt;
    viewEnd = dragEnd + dt;
    clampView();
    followEnd = atEnd(Math.max(1, snapshot.totalEffectiveSec) * 1.02, viewEnd - viewStart);
    redraw();
    return;
  }
  const { start, end } = chartRange(snapshot);
  const q = nearestPoint(snapshot, timeAtClientX(e.clientX, rect, start, end));
  if (!q) return;
  els.tip.textContent = hoverText(snapshot.unitStyle, q.tActive, q.tokens, q.slope);
  els.tip.style.display = 'block';
  // #tip 是 .chartbox（position:relative）的绝对定位子元素；canvas 相对它还有 padding 偏移。
  // 用 offsetLeft / offsetTop 换算，避免把 canvas 坐标直接当 chartbox 坐标（差一个 8px padding）。
  const box = els.canvas.offsetParent as HTMLElement | null;
  const ox = els.canvas.offsetLeft;
  const oy = els.canvas.offsetTop;
  const tw = els.tip.offsetWidth || 190;
  const th = els.tip.offsetHeight || 62;
  const maxLeft = Math.max(0, (box?.clientWidth ?? rect.width) - tw - 12);
  const maxTop = Math.max(0, (box?.clientHeight ?? rect.height) - th - 12);
  els.tip.style.left = `${Math.min(Math.max(4, ox + px + 12), maxLeft)}px`;
  els.tip.style.top = `${Math.min(Math.max(4, oy + e.clientY - rect.top - 62), maxTop)}px`;
});

els.canvas.addEventListener('mouseleave', () => {
  els.tip.style.display = 'none';
  dragActive = false;
});

els.canvas.addEventListener('mousedown', (e: MouseEvent) => {
  if (!snapshot) return;
  const { start, end } = chartRange(snapshot);
  dragActive = true;
  autoFollow = false;
  followEnd = atEnd(Math.max(1, snapshot.totalEffectiveSec) * 1.02, end - start);
  dragX = e.clientX;
  dragStart = start;
  dragEnd = end;
  els.tip.style.display = 'none';
});

window.addEventListener('mouseup', () => { dragActive = false; });

els.canvas.addEventListener('dblclick', () => {
  autoFollow = true;
  followEnd = true;
  redraw();
});

els.canvas.addEventListener('wheel', (e: WheelEvent) => {
  if (!snapshot) return;
  e.preventDefault();
  const rect = els.canvas.getBoundingClientRect();
  const { start, end } = chartRange(snapshot);
  const span = end - start;
  const anchor = timeAtClientX(e.clientX, rect, start, end);
  const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
  const newSpan = Math.max(1, Math.min(Math.max(1, snapshot.totalEffectiveSec) * 1.02, span * factor));
  viewStart = anchor - ((anchor - start) / span) * newSpan;
  viewEnd = viewStart + newSpan;
  autoFollow = false;
  clampView();
  const total = Math.max(1, snapshot.totalEffectiveSec) * 1.02;
  syncAutoFollowOnFullRange(total);
  followEnd = autoFollow ? true : atEnd(total, viewEnd - viewStart);
  redraw();
}, { passive: false });

function clampView(): void {
  const total = snapshot ? Math.max(1, snapshot.totalEffectiveSec) * 1.02 : 1;
  const span = Math.max(1, viewEnd - viewStart);
  if (viewStart < 0) { viewStart = 0; viewEnd = span; }
  if (viewEnd > total) { viewEnd = total; viewStart = Math.max(0, total - span); }
  if (viewEnd - viewStart < 1) viewEnd = viewStart + 1;
}

window.addEventListener('resize', () => redraw());

/* ---------------- 消息通道 ---------------- */

window.addEventListener('message', (event: MessageEvent<HostToWebview>) => {
  const msg = event.data;
  if (msg.type === MSG.UPDATE) {
    snapshot = msg.snapshot;
    if (msg.config.locale !== webviewLocale) applyLocale(msg.config.locale);
    const key = JSON.stringify(msg.config);
    if (config !== null && key !== lastConfigKey) showSettingsMsg(L().configSaved);
    lastConfigKey = key;
    config = msg.config;
    fields = msg.config.exportFields;
    syncSettingsForm(msg.config);
    advanceView(snapshot); // 缩放视图贴末端时随实时数据滚动
    renderCards(snapshot);
    renderMeta(snapshot);
    redraw();
  } else if (msg.type === MSG.CONFIG_REJECTED) {
    showSettingsMsg(L().configRejected, true);
  } else if (msg.type === MSG.REQUEST_EXPORT) {
    try {
      const dataUrl = renderExportPng();
      vscode.postMessage({ type: MSG.EXPORT_PNG, dataUrl });
    } catch (err) {
      vscode.postMessage({
        type: MSG.EXPORT_FAILED,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
});

vscode.postMessage({ type: MSG.READY });
