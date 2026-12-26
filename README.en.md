# TypingTPS

[简体中文](https://github.com/CodingNovice1024/typing-tps/blob/main/README.md) · English

TypingTPS = Typing + TPS (tokens per second, i.e. token/s): live typing speed measured with the official DeepSeek tokenizer, with CPM, a cumulative token curve, and pause exclusion.

[![License](https://img.shields.io/github/license/CodingNovice1024/typing-tps)](LICENSE)
[![Stars](https://img.shields.io/github/stars/CodingNovice1024/typing-tps)](https://github.com/CodingNovice1024/typing-tps/stargazers)
[![Forks](https://img.shields.io/github/forks/CodingNovice1024/typing-tps)](https://github.com/CodingNovice1024/typing-tps/network/members)
[![Issues](https://img.shields.io/github/issues/CodingNovice1024/typing-tps)](https://github.com/CodingNovice1024/typing-tps/issues)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.80.0-blue)](https://code.visualstudio.com/)

A purely local VS Code extension: it measures human typing speed, but in the same `token/s` unit as AI output. The status bar shows the last 60 seconds of speed, CPM, and the number of tokens typed; the Webview panel shows the cumulative token curve, total duration, and average speed; a whole session can be exported as a PNG report.

The extension ID is `codingnovice1024.typing-tps`, version `0.2.0`, requiring VS Code `^1.80.0`, activated on `onStartupFinished`. It makes no network requests at runtime, has no telemetry, and keeps session data in memory only.

---

## Features

- ✨ **Official tokenizer fidelity**: ships `tokenizer.json` (HF BPE, 128000 vocab / 127741 merges / 1283 added tokens) and `tokenizer_config.json`, encoded inside the extension host by pure-JS `@huggingface/tokenizers`; no local Python environment needed.
- 🚀 **Three status bar readings**: `⌨ 12.34 token/s · 320 CPM · 1,284 token`. Normally shows the `⌨ ` prefix, switching to `⏸ ` when stopped and `❄ ` when manually frozen; the three are mutually exclusive. Speed has 2 decimals, CPM is rounded to an integer, and the count uses thousands separators; the tooltip adds total duration, average speed, active threshold, and session start time.
- 🔒 **Net-contribution method**: only text typed in this session that still exists is counted, and the whole text is re-tokenized after every change; deleting, undo, and redo make the count and curve fall back, and existing file content is never counted. Each document has its own isolated contribution buffer.
- 📦 **Effective timeline**: if the gap between two inputs exceeds the active threshold, the whole gap is excluded from total duration. The threshold is adjustable from `0–60` seconds; `0` means pauses are counted too. The curve's x-axis is cumulative effective time.
- 📊 **CPM and speed from the same window**: both use the same last-60-second window and the same denominator; when deletion brings the window delta down to 0, `0.00` / `0` is shown, never a minus sign.
- ⌨️ **Counting Ctrl+V is deliberate, not a bug**: compared to AI, pasting is a skill unique to us. A whole paste is counted at once with no smoothing, briefly raising the readings and leaving a steep step in the curve — that is a feature.
- ❄️ **Manual freeze**: `Ctrl+Alt+Shift+T` (macOS `Cmd+Alt+Shift+T`) freezes every reading; new input or pressing the shortcut again resumes. Time spent frozen is never counted in total duration.
- 🛠️ **In-panel settings**: a visual form for 6 settings and 5 command buttons; changes are written to user-level settings immediately.
- 🌐 **English and Chinese UI**: `typingTps.language` defaults to `auto`, choosing Chinese or English from the VS Code display language (which follows the system by default); any other language, or when it cannot be determined, uses English. It can also be pinned to `en` / `zh-cn`.
- 🖼️ **PNG report export**: full curve, peak / minimum / average speed, total duration, total tokens, active threshold and its change history.

---

## Installation

```bash
code --install-extension typing-tps-0.2.0.vsix
```

Or choose the `.vsix` file in the Extensions view under `⋯` → **Install from VSIX…**. Release packages are distributed manually via this repository; the extension is not published to any marketplace.

Build from source (scripts in `package.json`):

```bash
npm install
npm run build      # esbuild dual-entry bundle + tsc --noEmit type check
npm test           # logic self-tests / host smoke / degradation smoke / catalog / ZIP self-tests
npm run package    # produces typing-tps-0.2.0.vsix
```

`npm run package` uses `scripts/pack.cjs` calling `scripts/zip.cjs`, generating a standard ZIP with Node's built-in `fs` + `zlib`; it does not call the system `zip`, so native Windows PowerShell / CMD works too. Fixed timestamps and sorting make the same input produce byte-identical output.

---

## Usage

1. Open any ordinary text file and start typing. The session is created when the extension activates, and readings begin accumulating with the **first countable document change** — no manual start needed.
2. Click the status bar (or run `TypingTPS: Open Typing Speed Panel`) to open the panel and see the curve.
3. **Ctrl+S** by default **stops and freezes** the session; typing afterwards starts a brand-new session.
4. To step away without ending the session: press **Ctrl+Alt+Shift+T** (macOS `Cmd+Alt+Shift+T`) for a manual freeze, then press again or keep typing to resume.
5. Expand **Settings** at the bottom of the panel to change settings or run commands via buttons.

### Status Bar

```
⌨ 12.34 token/s · 320 CPM · 1,284 token
```

- When a pause exceeds the active threshold, or deletion brings the window delta to 0: `⌨ 0.00 token/s · 0 CPM · 1,284 token`
- The three prefixes are mutually exclusive: `⌨ ` while running, `⏸ ` when stopped, `❄ ` when manually frozen. They never appear together, and switching the UI language does not affect them.
- The tooltip shows total duration (`mm:ss.s`), average speed, current active threshold (`0s` shown as `Off`), and session start time, and is labeled "Last 60 seconds (average)". Its wording switches with the UI language (Chinese shows "最近 60 秒平均" and "关闭"); the number formats do not change.

### Panel and PNG Export

The panel draws with Canvas 2D, without a chart library: the main curve is cumulative tokens (including fallbacks; instantaneous slope can be negative), overlaid with a thin 60s-average line (right axis), and vertical lines mark threshold changes. Manual freeze segments are not marked on the curve, and all drawing is clipped to the plot area. Hover shows the point's time, cumulative count, and speed at that moment (the tooltip is always clamped inside the canvas); scroll to zoom, drag to pan, double-click to reset auto-follow, and it follows the VS Code light/dark theme. A zoomed view hugging the data's end advances with live data; panning into history fixes the view; zooming out to the full range (`T=0.0 → latest s`) returns to full-range auto-follow.

`TypingTPS: Export Session Report (PNG)` opens a save dialog with the default file name `typing-tps-YYYYMMDD-HHmmss.png` and the default directory set to the workspace root (or the user's home directory if there is no workspace). The image is rendered at 2× pixel density and contains:

- A header title and session start/end times (a purely static report, with no running-state text)
- Full curve + thin 60s-average line + threshold-change vertical lines, with a **legend strip** above the curve for the main curve (left axis), the 60s-average line (right axis), and threshold changes; no manual-freeze-segment legend
- Peak Typing Speed, Minimum Typing Speed (above 0 token/s), Average `token/s`, Total Duration, Total Tokens, Active Threshold (stat card text switches with the UI language)
- Active Threshold History (initial value + each changed value + time point)
- Canvas height calculated dynamically from the number of stat cards and history lines

Peak and minimum both come from the **60s rolling average** (`rolling60`) of the complete sample sequence; the thin 60s-average line drawn over the curve is the same metric evaluated at the plot points. Peak includes paste spikes without clipping; minimum is the smallest value strictly greater than 0, shown as `—` when all are 0. The footer states "Peak / minimum come from the 60s rolling-average series; Average … = total tokens / total duration", explaining it separately from the "Average" metric.

### Manual Freeze (`❄`)

Unlike pause exclusion, it actively declares "I am not typing"; unlike stopping, it does not end the session. Pressing it freezes all readings and stops the timeline; time spent frozen is never counted in total duration (taking priority over `activeThreshold = 0`). It resumes on the first new countable input, or by pressing the shortcut again; that input counts tokens / characters and refreshes the window normally, but the whole gap since the previous input contributes no time. Priority: save silent window > manual freeze; with `stopOn = onSave`, Ctrl+S stops first, ending the session and clearing the freeze state. The freeze count and total time can enter the stat cards via `freezeCount` / `freezeDuration` in `typingTps.exportFields`.

---

## Commands, Settings, and Export Fields

### Commands

| Command ID | Command Palette Title |
|---|---|
| `typingTps.openPanel` | TypingTPS: Open Typing Speed Panel |
| `typingTps.start` | TypingTPS: Start Measuring |
| `typingTps.stop` | TypingTPS: Stop Measuring |
| `typingTps.reset` | TypingTPS: Reset Session |
| `typingTps.export` | TypingTPS: Export Session Report (PNG) |
| `typingTps.toggleFreeze` | TypingTPS: Freeze / Resume |

Command Palette titles come from VS Code's localization mechanism reading `package.nls.json` (English by default); when a Chinese language pack is installed, `package.nls.zh-cn.json` is read instead and Chinese titles are shown. This part is decided by the VS Code display language and is not controlled by `typingTps.language`; the status bar, panel, settings UI, and export image text inside the extension are switched by `typingTps.language`.

Only `typingTps.toggleFreeze` has a default keybinding (Windows/Linux `Ctrl+Alt+Shift+T`, macOS `Cmd+Alt+Shift+T`, `when: "editorTextFocus"`). The panel's **Actions** section under Settings has 5 command buttons: Start, Stop & Freeze, Reset Session, Export PNG, Freeze / Resume; clicking a button is equivalent to running the command, and button labels switch with the UI language. `typingTps.openPanel` has no button; clicking the status bar and the Command Palette serve that purpose.

Custom keybindings (`keybindings.json`), for example binding stop to `Ctrl+Alt+S` and unbinding the default freeze key:

```json
[
  {
    "key": "ctrl+alt+s",
    "command": "typingTps.stop",
    "when": "editorTextFocus"
  },
  {
    "key": "ctrl+alt+shift+t",
    "command": "-typingTps.toggleFreeze"
  }
]
```

Custom bindings in `keybindings.json` take priority over the extension's contributed default; the example above also shows how to unbind the default key with `-typingTps.toggleFreeze`.

### Settings

All use the `typingTps.*` prefix, hot-reload, apply only afterwards, and are never retroactive.

| Setting | Type | Default | Description |
|---|---|---|---|
| `typingTps.activeThreshold` | number | `3.0` | Active duration threshold in seconds, range `0–60` (inclusive). If the gap between two inputs exceeds it, the **whole** gap is excluded from total duration (not just the excess). `0` disables automatic exclusion: all pauses count toward total duration, but the tail from "last input → stop" still does not |
| `typingTps.stopOn` | enum | `"onSave"` | `"onSave"` = stop and freeze on a manual save (Ctrl+S); `"manual"` = only via a command or custom shortcut. Auto save does not trigger a stop |
| `typingTps.excludeSaveWindow` | boolean | `true` | Whether to count formatting-on-save changes. Checked (default) = exclude document changes in the save window (formatOnSave, codeActionsOnSave, LSP save fixes, etc.); unchecked = count them as normal input in tokens and curve. The window runs from the will-save event → did-save event (or a 500ms timeout fallback). Note that with `stopOn = onSave`, Ctrl+S freezes the session first, so those changes still do not count — set the stop condition to `manual`; in stopped / manually frozen states, changes in the window are always discarded, without changing frozen readings or accidentally starting a new session |
| `typingTps.unitStyle` | enum | `"token"` | `"token"` shows `token/s` / `token`, `"tok"` shows `tok/s` / `tok`. Affects only positions where a unit appears; places where token is used as a noun in Chinese (e.g. "总 token 数", "累计 token") always stay `token`. `tok` is never pluralized by count, and `CPM` is always `CPM` |
| `typingTps.exportFields` | string[] | 6 items | Stat card fields for the panel and exported PNG, 9 options, see the table below |
| `typingTps.language` | enum | `"auto"` | UI language. `"auto"` = follow the VS Code display language (which follows the system language by default, falling back to the runtime locale if unavailable); only Chinese uses Chinese, and any other or undeterminable language uses English. `"en"` = English; `"zh-cn"` = Simplified Chinese. Switching takes effect immediately, without resetting the session or retroactively changing recorded data |

Every threshold change is recorded in the session history and listed in the exported PNG with the initial value, each changed value, and the time point (position on the effective timeline `T=xx.x s` + wall clock `HH:MM:SS`); changing to `0s` mid-session is recorded too.

**Settings UI**: an expandable **Settings** section at the bottom of the panel (opened by clicking the status bar). All 6 settings have controls, and changes are written immediately to user-level settings (`ConfigurationTarget.Global`); the panel is backfilled with the latest values by host refresh messages, skipping the currently focused control so editing is not interrupted. Writes go through a key whitelist and value validation, invalid values are rejected with a prompt, and command buttons go through a command whitelist. The settings UI is just another entry point: the Command Palette, `settings.json`, shortcuts, and the settings UI all read and write the same configuration.

### Export Fields

`typingTps.exportFields` offers 9 fields, with the first 6 checked by default:

| Field Key | Checkbox Name | Default |
|---|---|---|
| `peakSpeed` | Peak Typing Speed | ✓ |
| `minSpeed` | Minimum Typing Speed | ✓ |
| `avgTokenPerSec` | Average Speed | ✓ |
| `totalDuration` | Total Duration | ✓ |
| `totalTokens` | Total Tokens | ✓ |
| `activeThresholdHistory` | Active Threshold | ✓ |
| `freezeCount` | Manual Freezes | — |
| `freezeDuration` | Total Freeze Time | — |
| `formattingIncluded` | Formatting on Save | — |

`formattingIncluded` records only the switch state at the moment of export (`Included` / `Excluded`), without counting occurrences or tokens and without affecting the timeline or curve. Unchecking everything is a valid configuration: the panel and exported image show `No stats selected — check them in Settings`, and do not silently fall back to the default 6 items. Fields are only added, never changing the layout skeleton.

---

## Measurement Definitions

In the table below, `C(t)` is cumulative token count, `Ch(t)` is cumulative Unicode code point count, and `T_active(t)` is cumulative effective seconds.

| Quantity | Definition |
|---|---|
| Tokens typed | Net-contribution method: text typed within the session that still exists, cached per document, concatenated, then `encode`d as a whole. Deleting, undo, and redo make the count fall back |
| Typing speed | `max(0, C(t) − C(t−60)) / min(60, T_active(t))`, in `token/s`, to 2 decimals. Clamped to zero when the window delta reaches 0; no minus sign |
| CPM | `60 × max(0, Ch(t) − Ch(t−60)) / min(60, T_active(t))`, same window and denominator as speed; characters counted as Unicode code points (1 for a Chinese character, 1 each for space, newline, indentation), rounded to an integer |
| Total duration | Cumulative effective time: the gap `Δt` between adjacent inputs is added only when `Δt ≤ active threshold`; if exceeded, the whole gap is excluded. Time before the first input is not counted, nor is the tail from the last input to stopping |
| Average speed | Final tokens typed / total duration, 2 decimals |
| Curve | Y-axis is cumulative token count (falls back on deletion), x-axis is cumulative effective time. The curve's slope is an **instantaneous** value (can be negative); the status bar and stat cards show the **60-second average**. The two are presented separately and never substituted for each other |

With threshold `0`, automatic exclusion is off: all adjacent gaps are added as-is, so pauses naturally lower the speed; the tail from "last input → stop" still does not count.

---

## Tokenizer Fidelity

Ships `tokenizer.json` (HF BPE, 128000 vocab / 127741 merges / 1283 added tokens) and `tokenizer_config.json` (`LlamaTokenizerFast`, `add_bos_token = false`, `add_eos_token = false`, `model_max_length = 16384`). Loaded inside the extension host with pure-JS `@huggingface/tokenizers`; according to [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md), it has been compared token-id by token-id with the official Python `tokenizers.encode(..., add_special_tokens=False)`.

- **`add_special_tokens = false`**: no BOS / EOS appended.
- **No truncation**: `model_max_length` is ignored; typing statistics should not truncate.
- **Added tokens recognized as-is**: for example, actually typing `<｜begin▁of▁sentence｜>` counts as 1 token, with no interception or cheating.
- **Whole-text recomputation**: BPE boundaries shift as neighboring characters change, so the entire "session net-contribution text" is encoded after every change, with no per-character addition or subtraction. The net-contribution text is never truncated or split.
- **Performance**: timing and tokenization are decoupled; the heartbeat is not throttled. Re-tokenization is merged at 120ms by default, extended to 300ms when the net-contribution text reaches 100,000 characters, with a panel hint "Long text, statistics may slow down". Curve points within the same 250ms wall-clock window are merged to the last value; plot points are capped at 2000, and downsampling preserves turning points and fallback points.
- **Failure degradation**: if tokenizer loading or encoding fails, the status bar shows "Tokenizer unavailable" with the real failure reason and the panel shows an error; the timeline keeps advancing and the net-contribution text is kept, but the token count is not updated and no curve points are produced (no horizontal plateau). A single catch-up recomputation runs after recovery; data is never silently dropped.

---

## Edge Behavior

- Session boundary: one independent session per VS Code window, accumulated across files; switching files / tabs, or the window losing focus, counts only as a pause and does not end the session. Only `file` / `untitled` documents are counted; diff and internal read-only views are excluded by URI characteristics; output, terminal, and other non-text-editor panels do not match the URI scheme and are not counted.
- Multiple windows do not interfere with each other; session data is in memory only, never persisted, and is lost when VS Code closes.
- Auto save (`files.autoSave` not `off`) does not stop the session; whether changes in the save window count is decided by `typingTps.excludeSaveWindow`, and in stopped / manually frozen states such changes are always discarded.
- Remote / SSH / WSL / Dev Container supported: the tokenizer ships with the `.vsix` and is read via `extensionUri` + `workspace.fs`, without locking the extension to a particular running side.
- VS Code's document change events cannot distinguish "typing / pasting / formatting / extension rewrite"; outside the save window everything is counted (zero false negatives); undo / redo participate in the net-contribution method as ordinary document changes, so the count follows the result. `TextDocumentSaveReason.Manual` is used only to decide whether a manual save stops the session.
- An out-of-range `activeThreshold` is clamped to the `0–60` bounds; invalid enum values fall back to the default.
- The UI language is resolved at runtime and hot-reloads with the setting: switching changes only text, not number formats, unit style, timeline, curve, or statistical results; `unitStyle` and `language` are independent.
- The save window has a 500ms timeout fallback; when `onWillSave` is absent, `onDidSave` makes up the stop decision without retroactively changing already-frozen data; Save All counts by document set and closes the save window only after all saves complete.

---

## Building and Testing from Source

Scripts in `package.json`: `build` (dual-entry bundle via `esbuild.config.js` + `tsc --noEmit`), `compile`, `watch`, `test`, `package` / `package:local` (`scripts/pack.cjs`), `vscode:prepublish`.

`npm test` runs in order:

| Test | Count |
|---|---|
| `tests/selfcheck.ts` logic self-tests | 175 |
| `tests/smoke.cjs` host smoke (real load of `dist/extension.js` with a fake vscode API) | 45 |
| `tests/degrade.cjs` tokenizer failure degradation smoke | 8 |
| `tests/catalog.cjs` catalog SSOT coverage check | 4 |
| `tests/zip.cjs` pure-Node ZIP self-tests | 13 |

Report issues: <https://github.com/CodingNovice1024/typing-tps/issues>.

---

## License

- This repository's code: **MIT**, see [`LICENSE`](LICENSE).
- Full third-party license text distributed with the `.vsix`: [`licenses/@huggingface/tokenizers/LICENSE`](licenses/@huggingface/tokenizers/LICENSE) (`@huggingface/tokenizers@0.2.0`, Apache-2.0), with the same file name as the upstream repository and byte-for-byte unchanged content; its path inside the package is `extension/licenses/@huggingface/tokenizers/LICENSE`.
- Third-party component licenses and the tokenizer file source are described in [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md); the official DeepSeek tokenizer files come from <https://cdn.deepseek.com/api-docs/deepseek_v4_tokenizer.zip>.
- No leftover data after uninstall (sessions are never written to disk).

---

## Author

**CodingNovice1024** · <https://github.com/CodingNovice1024/typing-tps>
