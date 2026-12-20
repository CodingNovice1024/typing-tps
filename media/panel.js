"use strict";
(() => {
  // src/protocol.ts
  var MSG = {
    READY: "ready",
    EXPORT_PNG: "exportPng",
    EXPORT_FAILED: "exportFailed",
    SET_CONFIG: "setConfig",
    RUN_COMMAND: "runCommand",
    UPDATE: "update",
    REQUEST_EXPORT: "requestExport",
    CONFIG_REJECTED: "configRejected"
  };
  var CMD = {
    OPEN_PANEL: "typingTps.openPanel",
    START: "typingTps.start",
    STOP: "typingTps.stop",
    RESET: "typingTps.reset",
    EXPORT: "typingTps.export",
    TOGGLE_FREEZE: "typingTps.toggleFreeze"
  };
  var STATE = {
    RUNNING: "running",
    FROZEN: "frozen",
    STOPPED: "stopped"
  };
  var UNIT_STYLE = {
    TOKEN: "token",
    TOK: "tok"
  };
  var CFG_KEY = {
    ACTIVE_THRESHOLD: "activeThreshold",
    STOP_ON: "stopOn",
    EXCLUDE_SAVE_WINDOW: "excludeSaveWindow",
    EXPORT_FIELDS: "exportFields",
    UNIT_STYLE: "unitStyle"
  };
  var FIELD = {
    PEAK_SPEED: "peakSpeed",
    MIN_SPEED: "minSpeed",
    AVG_TOKEN_PER_SEC: "avgTokenPerSec",
    TOTAL_DURATION: "totalDuration",
    TOTAL_TOKENS: "totalTokens",
    ACTIVE_THRESHOLD_HISTORY: "activeThresholdHistory",
    FREEZE_COUNT: "freezeCount",
    FREEZE_DURATION: "freezeDuration",
    FORMATTING_INCLUDED: "formattingIncluded"
  };
  var DEFAULT_EXPORT_FIELDS = [
    FIELD.PEAK_SPEED,
    FIELD.MIN_SPEED,
    FIELD.AVG_TOKEN_PER_SEC,
    FIELD.TOTAL_DURATION,
    FIELD.TOTAL_TOKENS,
    FIELD.ACTIVE_THRESHOLD_HISTORY
  ];
  var EXPORT_FIELD_OPTIONS = [
    ...DEFAULT_EXPORT_FIELDS,
    FIELD.FREEZE_COUNT,
    FIELD.FREEZE_DURATION,
    FIELD.FORMATTING_INCLUDED
  ];
  var CONFIG_KEYS = Object.values(CFG_KEY);

  // src/units.ts
  function formatSpeed(value) {
    return Math.max(0, value).toFixed(2);
  }
  function formatCount(value) {
    return Math.max(0, Math.floor(value)).toLocaleString("en-US");
  }
  function formatDuration(seconds) {
    const s = Math.max(0, seconds);
    const m = Math.floor(s / 60);
    const rest = s - m * 60;
    return `${String(m).padStart(2, "0")}:${rest.toFixed(1).padStart(4, "0")}`;
  }
  function wallClock(epochMs) {
    const d = new Date(epochMs);
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  // src/i18n.ts
  var TERM_TOKEN = "token";
  function speedUnit(style) {
    return style === UNIT_STYLE.TOK ? "tok/s" : "token/s";
  }
  function countUnit(style) {
    return style === UNIT_STYLE.TOK ? "tok" : "token";
  }
  var REPORT_TITLE = "TypingTPS \xB7 \u4F1A\u8BDD\u62A5\u544A";
  var TOKENIZER_UNAVAILABLE = "\u5206\u8BCD\u5668\u4E0D\u53EF\u7528";
  var SLOW_MODE_HINT = "\u5185\u5BB9\u8F83\u957F\uFF0C\u7EDF\u8BA1\u53EF\u80FD\u53D8\u6162";
  var WAITING_FOR_INPUT = "\u7B49\u5F85\u8F93\u5165\u2026";
  var LEGEND_LEFT_AXIS = "\uFF08\u5DE6\u8F74\uFF09";
  var LEGEND_RIGHT_AXIS = "\uFF08\u53F3\u8F74\uFF09";
  var CARD_FREEZE_COUNT = "\u624B\u52A8\u5B9A\u683C\u6B21\u6570";
  var CARD_FREEZE_DURATION = "\u5B9A\u683C\u603B\u65F6\u957F";
  var EXPORT_NO_DATA = "\u6682\u65E0\u4F1A\u8BDD\u6570\u636E";
  var EXPORT_CANVAS_UNAVAILABLE = "Canvas 2D \u4E0D\u53EF\u7528";
  var DASH = "\u2014";
  function formatThreshold(value) {
    return value === 0 ? "\u5173\u95ED" : `${value.toFixed(1)}s`;
  }
  function reportSessionRange(start, end) {
    return `\u4F1A\u8BDD\u65F6\u95F4 ${start} \u2014 ${end}`;
  }
  function reportFooter(avgLabel) {
    return `\u6700\u9AD8 / \u6700\u4F4E\u53D6\u81EA 60s \u6EDA\u52A8\u5E73\u5747\u5E8F\u5217\uFF1B${avgLabel} = \u603B ${TERM_TOKEN} \u6570 / \u603B\u7528\u65F6\u3002`;
  }
  var STATE_LABEL = {
    [STATE.RUNNING]: "\u8FD0\u884C\u4E2D",
    [STATE.FROZEN]: "\u624B\u52A8\u5B9A\u683C",
    [STATE.STOPPED]: "\u5DF2\u5B9A\u683C"
  };
  function cardLabels(style) {
    return {
      peak: "\u6700\u9AD8\u6253\u5B57\u901F\u5EA6",
      min: `\u6700\u4F4E\u6253\u5B57\u901F\u5EA6\uFF080 ${speedUnit(style)} \u4EE5\u4E0A\uFF09`,
      avg: `\u5E73\u5747 ${speedUnit(style)}`,
      duration: "\u603B\u7528\u65F6",
      totalTokens: `\u603B ${TERM_TOKEN} \u6570`,
      threshold: "\u5F53\u524D\u6D3B\u8DC3\u9608\u503C",
      thresholdHistory: "\u6D3B\u8DC3\u9608\u503C\u53D8\u66F4\u53F2",
      sessionRange: "\u4F1A\u8BDD\u65F6\u95F4"
    };
  }
  function legendLabels(style) {
    return {
      cumulative: `\u7D2F\u8BA1 ${TERM_TOKEN}`,
      rolling: "60s \u5E73\u5747",
      yAxis: countUnit(style),
      xAxis: "\u6709\u6548\u65F6\u95F4 / s",
      freeze: "\u624B\u52A8\u5B9A\u683C\u6BB5",
      thresholdMark: "\u9608\u503C\u53D8\u66F4"
    };
  }
  function hoverText(style, tActive, tokens, slope) {
    return [
      `T=${tActive.toFixed(1)} s`,
      `\u7D2F\u8BA1 ${formatCount(tokens)} ${countUnit(style)}`,
      `\u6B64\u523B\u901F\u5EA6 ${slope >= 0 ? "+" : ""}${slope.toFixed(2)} ${speedUnit(style)}`
    ].join("\n");
  }
  function cardValues(s) {
    return {
      peak: s.peak === null ? DASH : `${formatSpeed(s.peak)} ${speedUnit(s.unitStyle)}`,
      min: s.min === null ? DASH : `${formatSpeed(s.min)} ${speedUnit(s.unitStyle)}`,
      avg: `${formatSpeed(s.avgSpeed)} ${speedUnit(s.unitStyle)}`,
      duration: formatDuration(s.totalEffectiveSec),
      totalTokens: `${formatCount(s.tokens)} ${countUnit(s.unitStyle)}`,
      threshold: formatThreshold(s.activeThreshold)
    };
  }
  function thresholdHistoryLine(change) {
    return `T=${change.tActive.toFixed(1)} s\uFF08${change.tWall}\uFF09\u2192 ${formatThreshold(change.value)}`;
  }
  var SETTINGS_TITLE = "\u8BBE\u7F6E";
  var SETTINGS_HINT = "\u6539\u52A8\u7ACB\u5373\u751F\u6548\uFF0C\u5DF2\u8BB0\u5F55\u7684\u6570\u636E\u4E0D\u53D8\u3002";
  var COMMANDS_TITLE = "\u64CD\u4F5C";
  var NO_EXPORT_FIELDS = "\u6CA1\u6709\u52FE\u9009\u7EDF\u8BA1\u9879\uFF0C\u53EF\u5728\u300C\u8BBE\u7F6E\u300D\u91CC\u52FE\u9009";
  var FORMATTING_STATE_LABEL = "\u4FDD\u5B58\u65F6\u683C\u5F0F\u5316\u53D8\u66F4";
  function formattingStateLabel(excludeSaveWindow) {
    return excludeSaveWindow === false ? "\u8BA1\u5165" : "\u5DF2\u6392\u9664";
  }
  var CONFIG_SAVED = "\u8BBE\u7F6E\u5DF2\u4FDD\u5B58";
  var CONFIG_REJECTED = "\u8BBE\u7F6E\u503C\u65E0\u6548\uFF0C\u672A\u5199\u5165";
  var settingsLabels = {
    [CFG_KEY.ACTIVE_THRESHOLD]: "\u6D3B\u8DC3\u65F6\u957F\uFF08\u79D2\uFF09",
    activeThresholdHint: "\u505C\u987F\u8D85\u8FC7\u8FD9\u4E2A\u79D2\u6570\u5C31\u4E0D\u8BA1\u5165\u603B\u7528\u65F6\uFF1B\u8BBE\u4E3A 0 \u8868\u793A\u505C\u987F\u4E5F\u8BA1\u65F6\u3002\u8303\u56F4 0\u201360\uFF0C\u6B65\u957F 0.1",
    [CFG_KEY.STOP_ON]: "\u505C\u6B62\u6761\u4EF6",
    stopOnOnSave: "\u4FDD\u5B58\u65F6\u505C\u6B62\uFF08Ctrl+S\uFF09",
    stopOnManual: "\u4EC5\u624B\u52A8\u505C\u6B62",
    [CFG_KEY.EXCLUDE_SAVE_WINDOW]: "\u4E0D\u628A\u4FDD\u5B58\u65F6\u7684\u81EA\u52A8\u683C\u5F0F\u5316\u7B97\u4F5C\u6253\u5B57",
    excludeSaveWindowHint: "\u53D6\u6D88\u52FE\u9009\u540E\uFF0C\u4FDD\u5B58\u65F6\u7684\u81EA\u52A8\u683C\u5F0F\u5316\u6539\u52A8\u4E5F\u4F1A\u8BA1\u5165\u3002\u82E5\u505C\u6B62\u6761\u4EF6\u4E3A\u300C\u4FDD\u5B58\u65F6\u505C\u6B62\u300D\uFF0C\u4FDD\u5B58\u65F6\u5DF2\u5148\u5B9A\u683C\uFF0C\u8FD9\u4E9B\u6539\u52A8\u4ECD\u4E0D\u8BA1\u5165\uFF0C\u9700\u6539\u4E3A\u300C\u4EC5\u624B\u52A8\u505C\u6B62\u300D\u3002",
    [CFG_KEY.UNIT_STYLE]: "\u5355\u4F4D\u6837\u5F0F",
    unitToken: "token/s \u4E0E token",
    unitTok: "tok/s \u4E0E tok",
    [CFG_KEY.EXPORT_FIELDS]: "\u663E\u793A\u54EA\u4E9B\u7EDF\u8BA1\u9879",
    exportFieldsHint: "\u52FE\u9009\u7684\u9879\u4F1A\u663E\u793A\u5728\u9762\u677F\u548C\u5BFC\u51FA\u56FE\u7247\u4E2D\u3002"
  };
  var commandButtons = [
    { command: CMD.START, label: "\u5F00\u59CB\u7EDF\u8BA1" },
    { command: CMD.STOP, label: "\u505C\u6B62\u5E76\u5B9A\u683C" },
    { command: CMD.RESET, label: "\u91CD\u7F6E\u4F1A\u8BDD" },
    { command: CMD.EXPORT, label: "\u5BFC\u51FA PNG" },
    { command: CMD.TOGGLE_FREEZE, label: "\u624B\u52A8\u5B9A\u683C / \u6062\u590D" }
  ];
  var exportFieldLabels = {
    [FIELD.PEAK_SPEED]: "\u6700\u9AD8\u6253\u5B57\u901F\u5EA6",
    [FIELD.MIN_SPEED]: "\u6700\u4F4E\u6253\u5B57\u901F\u5EA6",
    [FIELD.AVG_TOKEN_PER_SEC]: "\u5E73\u5747\u901F\u5EA6",
    [FIELD.TOTAL_DURATION]: "\u603B\u7528\u65F6",
    [FIELD.TOTAL_TOKENS]: "\u603B token \u6570",
    [FIELD.ACTIVE_THRESHOLD_HISTORY]: "\u5F53\u524D\u6D3B\u8DC3\u9608\u503C",
    [FIELD.FREEZE_COUNT]: "\u624B\u52A8\u5B9A\u683C\u6B21\u6570",
    [FIELD.FREEZE_DURATION]: "\u5B9A\u683C\u603B\u65F6\u957F",
    [FIELD.FORMATTING_INCLUDED]: "\u4FDD\u5B58\u65F6\u683C\u5F0F\u5316\u53D8\u66F4"
  };

  // src/webview/panelMain.ts
  var vscode = acquireVsCodeApi();
  var els = {
    state: document.getElementById("state"),
    sub: document.getElementById("sub"),
    err: document.getElementById("err"),
    cards: document.getElementById("cards"),
    canvas: document.getElementById("chart"),
    tip: document.getElementById("tip"),
    legend: document.getElementById("legend"),
    notice: document.getElementById("notice"),
    hist: document.getElementById("hist"),
    settingsTitle: document.getElementById("settings-title"),
    settingsHint: document.getElementById("settings-hint"),
    settingsForm: document.getElementById("settings-form"),
    commandsTitle: document.getElementById("commands-title"),
    commandButtons: document.getElementById("command-buttons"),
    settingsMsg: document.getElementById("settings-msg")
  };
  var snapshot = null;
  var config = null;
  var fields = [];
  var lastConfigKey = "";
  var autoFollow = true;
  var followEnd = true;
  var viewStart = 0;
  var viewEnd = 1;
  var dragActive = false;
  var dragX = 0;
  var dragStart = 0;
  var dragEnd = 0;
  function esc(s) {
    return s.replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
    );
  }
  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function palette() {
    const sub = getComputedStyle(els.sub);
    const box = document.querySelector(".chartbox");
    const boxStyle = box ? getComputedStyle(box) : null;
    return {
      fg: getComputedStyle(document.body).color || "#cccccc",
      bg: getComputedStyle(document.body).backgroundColor || "#1e1e1e",
      panel: boxStyle?.backgroundColor || "#252526",
      border: boxStyle?.borderColor || "#3c3c3c",
      muted: sub.color || "#8b8b8b",
      accent: cssVar("--vscode-charts-blue", "#4aa3ff"),
      warn: cssVar("--vscode-charts-orange", "#f0a030"),
      freeze: cssVar("--vscode-charts-purple", "#a678e2")
    };
  }
  function freezeWallDuration(s) {
    return s.freezeSegments.reduce((a, f) => a + Math.max(0, f.durationSec ?? 0), 0);
  }
  function cardCatalog(s) {
    const labels = cardLabels(s.unitStyle);
    const values = cardValues(s);
    return {
      [FIELD.PEAK_SPEED]: { k: labels.peak, v: values.peak },
      [FIELD.MIN_SPEED]: { k: labels.min, v: values.min },
      [FIELD.AVG_TOKEN_PER_SEC]: { k: labels.avg, v: values.avg },
      [FIELD.TOTAL_DURATION]: { k: labels.duration, v: values.duration },
      [FIELD.TOTAL_TOKENS]: { k: labels.totalTokens, v: values.totalTokens },
      [FIELD.ACTIVE_THRESHOLD_HISTORY]: { k: labels.threshold, v: values.threshold },
      [FIELD.FREEZE_COUNT]: { k: CARD_FREEZE_COUNT, v: String(s.freezeSegments.length) },
      [FIELD.FREEZE_DURATION]: { k: CARD_FREEZE_DURATION, v: formatDuration(freezeWallDuration(s)) },
      // 只记录导出那一刻的开关状态，不统计次数 / token、不影响时间轴与曲线
      [FIELD.FORMATTING_INCLUDED]: { k: FORMATTING_STATE_LABEL, v: formattingStateLabel(config?.excludeSaveWindow) }
    };
  }
  function renderCards(s) {
    const map = cardCatalog(s);
    const cards = fields.filter((f) => map[f]).map((f) => `<div class="card"><div class="k">${esc(map[f].k)}</div><div class="v">${esc(map[f].v)}</div></div>`);
    els.cards.innerHTML = cards.length > 0 ? cards.join("") : `<div class="card"><div class="k">${esc(NO_EXPORT_FIELDS)}</div></div>`;
  }
  function renderMeta(s) {
    els.state.textContent = STATE_LABEL[s.state];
    const labels = cardLabels(s.unitStyle);
    const legend = legendLabels(s.unitStyle);
    const p = palette();
    els.legend.innerHTML = `<span><i style="background:${p.accent}"></i>${esc(legend.cumulative)}</span><span><i style="background:${p.warn}"></i>${esc(legend.rolling)}</span><span><i style="background:${p.muted}"></i>${esc(legend.thresholdMark)}</span>`;
    els.hist.innerHTML = `<b>${esc(labels.thresholdHistory)}</b><br>` + s.thresholdHistory.map((c) => esc(thresholdHistoryLine(c))).join("<br>") + `<br><b>${esc(labels.sessionRange)}</b> <span id="session-range"></span>`;
    updateSessionRange();
    if (!s.tokenizerReady) {
      els.err.style.display = "block";
      els.err.textContent = TOKENIZER_UNAVAILABLE + (s.error ? `\uFF1A${s.error}` : "");
    } else {
      els.err.style.display = "none";
    }
    if (s.slowMode) {
      els.notice.style.display = "block";
      els.notice.textContent = SLOW_MODE_HINT;
    } else {
      els.notice.style.display = "none";
    }
  }
  function updateSessionRange() {
    if (!snapshot) return;
    const el = document.getElementById("session-range");
    if (!el) return;
    const end = snapshot.finishedAtWall ?? Date.now();
    el.textContent = `${wallClock(snapshot.startedAtWall)} \u2014 ${wallClock(end)}`;
  }
  window.setInterval(updateSessionRange, 1e3);
  function showSettingsMsg(text, isError = false) {
    els.settingsMsg.textContent = text;
    els.settingsMsg.style.color = isError ? "var(--vscode-errorForeground, #f44)" : "var(--muted)";
    window.setTimeout(() => {
      if (els.settingsMsg.textContent === text) els.settingsMsg.textContent = "";
    }, 2500);
  }
  function buildSettingsUi() {
    const L = settingsLabels;
    els.settingsTitle.textContent = SETTINGS_TITLE;
    els.settingsHint.textContent = SETTINGS_HINT;
    els.commandsTitle.textContent = COMMANDS_TITLE;
    els.settingsForm.innerHTML = `
    <div class="field">
      <label for="cfg-${CFG_KEY.ACTIVE_THRESHOLD}">${esc(L[CFG_KEY.ACTIVE_THRESHOLD])}</label>
      <div>
        <input id="cfg-${CFG_KEY.ACTIVE_THRESHOLD}" data-key="${CFG_KEY.ACTIVE_THRESHOLD}" type="number" min="0" max="60" step="0.1" />
        <div class="hintline">${esc(L.activeThresholdHint)}</div>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.STOP_ON}">${esc(L[CFG_KEY.STOP_ON])}</label>
      <div>
        <select id="cfg-${CFG_KEY.STOP_ON}" data-key="${CFG_KEY.STOP_ON}">
          <option value="onSave">${esc(L.stopOnOnSave)}</option>
          <option value="manual">${esc(L.stopOnManual)}</option>
        </select>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.EXCLUDE_SAVE_WINDOW}">${esc(L[CFG_KEY.EXCLUDE_SAVE_WINDOW])}</label>
      <div>
        <label class="checkline"><input id="cfg-${CFG_KEY.EXCLUDE_SAVE_WINDOW}" data-key="${CFG_KEY.EXCLUDE_SAVE_WINDOW}" type="checkbox" />${esc(L[CFG_KEY.EXCLUDE_SAVE_WINDOW])}</label>
        <div class="hintline">${esc(L.excludeSaveWindowHint)}</div>
      </div>
    </div>
    <div class="field">
      <label for="cfg-${CFG_KEY.UNIT_STYLE}">${esc(L[CFG_KEY.UNIT_STYLE])}</label>
      <div>
        <select id="cfg-${CFG_KEY.UNIT_STYLE}" data-key="${CFG_KEY.UNIT_STYLE}">
          <option value="token">${esc(L.unitToken)}</option>
          <option value="tok">${esc(L.unitTok)}</option>
        </select>
      </div>
    </div>
    <div class="field">
      <label>${esc(L[CFG_KEY.EXPORT_FIELDS])}</label>
      <div>
        <div class="checkgrid">${EXPORT_FIELD_OPTIONS.map(
      (f) => `<label class="checkline"><input type="checkbox" data-field="${esc(f)}" />${esc(exportFieldLabels[f] ?? f)}</label>`
    ).join("")}</div>
        <div class="hintline">${esc(L.exportFieldsHint)}</div>
      </div>
    </div>`;
    els.commandButtons.innerHTML = commandButtons.map((b) => `<button type="button" data-command="${esc(b.command)}">${esc(b.label)}</button>`).join("");
    els.settingsForm.querySelectorAll("[data-key]").forEach((el) => {
      el.addEventListener("change", () => {
        const key = el.dataset.key;
        let value;
        if (el instanceof HTMLInputElement && el.type === "checkbox") value = el.checked;
        else if (el instanceof HTMLInputElement && el.type === "number") value = el.valueAsNumber;
        else value = el.value;
        vscode.postMessage({ type: MSG.SET_CONFIG, key, value });
      });
    });
    els.settingsForm.querySelectorAll("input[data-field]").forEach((box) => {
      box.addEventListener("change", () => {
        const chosen = Array.from(
          els.settingsForm.querySelectorAll("input[data-field]:checked")
        ).map((b) => b.dataset.field);
        vscode.postMessage({ type: MSG.SET_CONFIG, key: CFG_KEY.EXPORT_FIELDS, value: chosen });
      });
    });
    els.commandButtons.querySelectorAll("button[data-command]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const command = btn.dataset.command;
        if (command) vscode.postMessage({ type: MSG.RUN_COMMAND, command });
      });
    });
  }
  function syncSettingsForm(c) {
    const inputs = els.settingsForm.querySelectorAll("[data-key]");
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
      }
    });
    els.settingsForm.querySelectorAll("input[data-field]").forEach((box) => {
      if (document.activeElement === box) return;
      box.checked = c.exportFields.includes(box.dataset.field ?? "");
    });
  }
  buildSettingsUi();
  function plotGeometry(rect, withLegendBox = false) {
    const padL = 58;
    const padR = 54;
    const padT = withLegendBox ? 46 : 14;
    const padB = 28;
    return {
      x: rect.x + padL,
      y: rect.y + padT,
      w: Math.max(1, rect.w - padL - padR),
      h: Math.max(1, rect.h - padT - padB)
    };
  }
  function chartRange(s) {
    const total = Math.max(1, s.totalEffectiveSec);
    if (autoFollow) return { start: 0, end: total * 1.02 };
    return { start: viewStart, end: viewEnd };
  }
  function atEnd(total, span) {
    return Math.abs(viewEnd - total) <= Math.max(0.5, span * 0.02);
  }
  function syncAutoFollowOnFullRange(total) {
    const span = viewEnd - viewStart;
    const eps = Math.max(0.5, span * 0.02);
    if (viewStart <= eps && viewEnd >= total - eps) {
      autoFollow = true;
      followEnd = true;
      viewStart = 0;
      viewEnd = total;
    }
  }
  function advanceView(s) {
    const total = Math.max(1, s.totalEffectiveSec) * 1.02;
    syncAutoFollowOnFullRange(total);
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
      if (viewStart < 0) {
        viewStart = 0;
        viewEnd = span;
      }
    } else {
      clampView();
    }
  }
  function drawChart(ctx, rect, s, forExport, withLegendBox = false) {
    const p = palette();
    const pts = s.points;
    const { start, end } = forExport ? { start: 0, end: Math.max(1, s.totalEffectiveSec) * 1.02 } : chartRange(s);
    const span = Math.max(1e-3, end - start);
    ctx.save();
    ctx.fillStyle = p.panel;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const plot = plotGeometry(rect, withLegendBox);
    const padL = 58;
    if (withLegendBox) {
      const legend2 = legendLabels(s.unitStyle);
      const items = [
        { color: p.accent, text: `${legend2.cumulative}${LEGEND_LEFT_AXIS}` },
        { color: p.warn, text: `${legend2.rolling}${LEGEND_RIGHT_AXIS}` },
        { color: p.muted, text: legend2.thresholdMark }
      ];
      ctx.font = "13px sans-serif";
      ctx.textAlign = "left";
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
    const X = (t) => plot.x + (t - start) / span * plot.w;
    const Y = (v) => plot.y + plot.h - v / yTop * plot.h;
    const YS = (v) => plot.y + plot.h - v / sTop * plot.h;
    ctx.font = "11px sans-serif";
    ctx.lineWidth = 1;
    ctx.strokeStyle = p.border;
    ctx.fillStyle = p.muted;
    for (let i = 0; i <= 4; i++) {
      const yy = plot.y + i / 4 * plot.h;
      ctx.beginPath();
      ctx.moveTo(plot.x, yy);
      ctx.lineTo(plot.x + plot.w, yy);
      ctx.stroke();
      const tv = yTop * (1 - i / 4);
      const sv = sTop * (1 - i / 4);
      ctx.textAlign = "right";
      ctx.fillText(formatCount(Math.round(tv)), plot.x - 6, yy + 4);
      ctx.textAlign = "left";
      ctx.fillText(formatSpeed(sv), plot.x + plot.w + 6, yy + 4);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = p.muted;
    const legend = legendLabels(s.unitStyle);
    ctx.fillText(`${legend.xAxis}  (T=${start.toFixed(1)} \u2192 ${end.toFixed(1)} s)`, plot.x + plot.w / 2, rect.y + rect.h - 8);
    ctx.save();
    ctx.translate(rect.x + 14, plot.y + plot.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(legend.yAxis, 0, 0);
    ctx.restore();
    if (pts.length === 0) {
      ctx.fillStyle = p.muted;
      ctx.textAlign = "center";
      ctx.fillText(WAITING_FOR_INPUT, plot.x + plot.w / 2, plot.y + plot.h / 2);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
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
    ctx.restore();
    ctx.restore();
  }
  function redraw() {
    if (!snapshot) return;
    const canvas = els.canvas;
    const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 300;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawChart(ctx, { x: 0, y: 0, w, h }, snapshot, false);
  }
  function renderExportPng() {
    const s = snapshot;
    if (!s) throw new Error(EXPORT_NO_DATA);
    const W = 1400;
    const DPR = 2;
    const labels = cardLabels(s.unitStyle);
    const catalog = cardCatalog(s);
    const cards = fields.filter((f) => catalog[f]).map((f) => catalog[f]);
    const cols = Math.min(3, Math.max(1, cards.length));
    const cw = (W - 96 - (cols - 1) * 14) / cols;
    const ch = 76;
    const top = 638;
    const rows = Math.max(1, Math.ceil(cards.length / cols));
    const histTop = top + rows * (ch + 12) + 22;
    const histLines = s.thresholdHistory.length;
    const footerY = Math.max(952, histTop + 26 + Math.max(0, histLines - 1) * 22 + 60);
    const H = footerY + 28;
    const canvas = document.createElement("canvas");
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(EXPORT_CANVAS_UNAVAILABLE);
    ctx.scale(DPR, DPR);
    const p = palette();
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = p.fg;
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(REPORT_TITLE, 48, 56);
    ctx.font = "15px sans-serif";
    ctx.fillStyle = p.muted;
    const endWall = s.finishedAtWall ? wallClock(s.finishedAtWall) : wallClock(Date.now());
    ctx.fillText(reportSessionRange(wallClock(s.startedAtWall), endWall), 48, 86);
    drawChart(ctx, { x: 48, y: 112, w: W - 96, h: 500 }, s, true, true);
    if (cards.length === 0) {
      ctx.fillStyle = p.muted;
      ctx.font = "14px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(NO_EXPORT_FIELDS, 48, top + 24);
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
      ctx.font = "14px sans-serif";
      ctx.fillText(c.k, x + 16, y + 28);
      ctx.fillStyle = p.fg;
      ctx.font = "bold 24px sans-serif";
      ctx.fillText(c.v, x + 16, y + 60);
    });
    ctx.fillStyle = p.fg;
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(labels.thresholdHistory, 48, histTop);
    ctx.font = "14px sans-serif";
    ctx.fillStyle = p.muted;
    s.thresholdHistory.forEach((c, i) => {
      ctx.fillText(thresholdHistoryLine(c), 64, histTop + 26 + i * 22);
    });
    ctx.font = "13px sans-serif";
    ctx.fillStyle = p.muted;
    ctx.fillText(
      reportFooter(labels.avg),
      48,
      footerY
    );
    return canvas.toDataURL("image/png");
  }
  function nearestPoint(s, t) {
    const pts = s.points;
    if (!pts.length) return null;
    let best = pts[0];
    let bd = Math.abs(best.tActive - t);
    for (const q of pts) {
      const d = Math.abs(q.tActive - t);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }
  function interactionPlot(rect) {
    return plotGeometry({ x: 0, y: 0, w: rect.width, h: rect.height });
  }
  function timeAtClientX(clientX, rect, start, end) {
    const plot = interactionPlot(rect);
    const px = clientX - rect.left - plot.x;
    return start + px / plot.w * (end - start);
  }
  els.canvas.addEventListener("mousemove", (e) => {
    if (!snapshot) return;
    const rect = els.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const plot = interactionPlot(rect);
    if (dragActive) {
      const { start: start2, end: end2 } = chartRange(snapshot);
      const span = end2 - start2;
      const dt = (dragX - e.clientX) / plot.w * span;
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
    els.tip.style.display = "block";
    const box = els.canvas.offsetParent;
    const ox = els.canvas.offsetLeft;
    const oy = els.canvas.offsetTop;
    const tw = els.tip.offsetWidth || 190;
    const th = els.tip.offsetHeight || 62;
    const maxLeft = Math.max(0, (box?.clientWidth ?? rect.width) - tw - 12);
    const maxTop = Math.max(0, (box?.clientHeight ?? rect.height) - th - 12);
    els.tip.style.left = `${Math.min(Math.max(4, ox + px + 12), maxLeft)}px`;
    els.tip.style.top = `${Math.min(Math.max(4, oy + e.clientY - rect.top - 62), maxTop)}px`;
  });
  els.canvas.addEventListener("mouseleave", () => {
    els.tip.style.display = "none";
    dragActive = false;
  });
  els.canvas.addEventListener("mousedown", (e) => {
    if (!snapshot) return;
    const { start, end } = chartRange(snapshot);
    dragActive = true;
    autoFollow = false;
    followEnd = atEnd(Math.max(1, snapshot.totalEffectiveSec) * 1.02, end - start);
    dragX = e.clientX;
    dragStart = start;
    dragEnd = end;
    els.tip.style.display = "none";
  });
  window.addEventListener("mouseup", () => {
    dragActive = false;
  });
  els.canvas.addEventListener("dblclick", () => {
    autoFollow = true;
    followEnd = true;
    redraw();
  });
  els.canvas.addEventListener("wheel", (e) => {
    if (!snapshot) return;
    e.preventDefault();
    const rect = els.canvas.getBoundingClientRect();
    const { start, end } = chartRange(snapshot);
    const span = end - start;
    const anchor = timeAtClientX(e.clientX, rect, start, end);
    const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const newSpan = Math.max(1, Math.min(Math.max(1, snapshot.totalEffectiveSec) * 1.02, span * factor));
    viewStart = anchor - (anchor - start) / span * newSpan;
    viewEnd = viewStart + newSpan;
    autoFollow = false;
    clampView();
    const total = Math.max(1, snapshot.totalEffectiveSec) * 1.02;
    syncAutoFollowOnFullRange(total);
    followEnd = autoFollow ? true : atEnd(total, viewEnd - viewStart);
    redraw();
  }, { passive: false });
  function clampView() {
    const total = snapshot ? Math.max(1, snapshot.totalEffectiveSec) * 1.02 : 1;
    const span = Math.max(1, viewEnd - viewStart);
    if (viewStart < 0) {
      viewStart = 0;
      viewEnd = span;
    }
    if (viewEnd > total) {
      viewEnd = total;
      viewStart = Math.max(0, total - span);
    }
    if (viewEnd - viewStart < 1) viewEnd = viewStart + 1;
  }
  window.addEventListener("resize", () => redraw());
  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (msg.type === MSG.UPDATE) {
      snapshot = msg.snapshot;
      const key = JSON.stringify(msg.config);
      if (config !== null && key !== lastConfigKey) showSettingsMsg(CONFIG_SAVED);
      lastConfigKey = key;
      config = msg.config;
      fields = msg.config.exportFields;
      syncSettingsForm(msg.config);
      advanceView(snapshot);
      renderCards(snapshot);
      renderMeta(snapshot);
      redraw();
    } else if (msg.type === MSG.CONFIG_REJECTED) {
      showSettingsMsg(CONFIG_REJECTED, true);
    } else if (msg.type === MSG.REQUEST_EXPORT) {
      try {
        const dataUrl = renderExportPng();
        vscode.postMessage({ type: MSG.EXPORT_PNG, dataUrl });
      } catch (err) {
        vscode.postMessage({
          type: MSG.EXPORT_FAILED,
          message: err instanceof Error ? err.message : String(err)
        });
      }
    }
  });
  vscode.postMessage({ type: MSG.READY });
})();
