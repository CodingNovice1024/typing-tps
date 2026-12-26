import * as vscode from 'vscode';
import type { ConfigView, HostToWebview, LiveSnapshot, Locale, WebviewToHost } from './types';
import { L, getLocale } from './i18n';
import { MSG } from './protocol';

function nonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 32; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}

export class Panel {
  private webviewPanel: vscode.WebviewPanel | undefined;
  private ready = false;
  private lastSnapshot: LiveSnapshot | null = null;
  private lastConfig: ConfigView | null = null;
  private pendingExport = false;
  /** 当前 HTML 使用的语言；设置切换时重建 HTML 使静态文案与 Webview 脚本同步换语言 */
  private htmlLocale: Locale | null = null;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly onMessage: (m: WebviewToHost) => void,
  ) {}

  show(): void {
    if (this.webviewPanel) {
      this.webviewPanel.reveal();
      return;
    }
    const p = vscode.window.createWebviewPanel(
      'typingTps.panel',
      L().panelTitle,
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
      },
    );
    this.htmlLocale = getLocale();
    p.webview.html = this.buildHtml(p.webview);
    p.webview.onDidReceiveMessage((m: WebviewToHost) => this.onMessage(m));
    p.onDidDispose(() => {
      this.webviewPanel = undefined;
      this.ready = false;
    });
    this.webviewPanel = p;
  }

  /** Webview 脚本加载完毕 */
  onReady(): void {
    this.ready = true;
    if (this.lastSnapshot && this.lastConfig) {
      this.post({ type: MSG.UPDATE, snapshot: this.lastSnapshot, config: this.lastConfig });
    }
    if (this.pendingExport) {
      this.pendingExport = false;
      this.post({ type: MSG.REQUEST_EXPORT });
    }
  }

  update(s: LiveSnapshot, config: ConfigView): void {
    this.lastSnapshot = s;
    this.lastConfig = config;
    if (this.ready && this.webviewPanel && config.locale !== this.htmlLocale) {
      // 语言切换：HTML 里的标题、副标题、<html lang> 与脚本都按新语言重建；
      // 重建后的 Webview 会再发 READY，onReady 补发最新快照与配置。
      this.htmlLocale = config.locale;
      this.ready = false;
      this.webviewPanel.webview.html = this.buildHtml(this.webviewPanel.webview);
      return;
    }
    if (this.ready) this.post({ type: MSG.UPDATE, snapshot: s, config });
  }

  /** 命令触发导出；面板未就绪时先排队，ready 后自动补发 */
  requestExport(): void {
    this.show();
    if (this.ready) this.post({ type: MSG.REQUEST_EXPORT });
    else this.pendingExport = true;
  }

  /** 设置值被宿主拒绝时通知面板 */
  notifyConfigRejected(): void {
    this.post({ type: MSG.CONFIG_REJECTED });
  }

  dispose(): void {
    this.webviewPanel?.dispose();
    this.webviewPanel = undefined;
  }

  private post(m: HostToWebview): void {
    void this.webviewPanel?.webview.postMessage(m);
  }

  private buildHtml(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'panel.js'),
    );
    const n = nonce();
    return `<!DOCTYPE html>
<html lang="${L().localeTag}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${n}'; img-src ${webview.cspSource} data:; font-src ${webview.cspSource};">
<title>${L().panelTitle}</title>
<style>
:root { --fg: var(--vscode-editor-foreground, #cccccc); --muted: var(--vscode-descriptionForeground, #8b8b8b);
        --bg: var(--vscode-editor-background, #1e1e1e); --panel: var(--vscode-editorWidget-background, #252526);
        --border: var(--vscode-panel-border, #3c3c3c); --accent: var(--vscode-charts-blue, #4af); --warn: var(--vscode-charts-orange, #fa0); }
* { box-sizing: border-box; }
body { margin: 0; padding: 14px 16px; color: var(--fg); background: var(--bg); font-family: var(--vscode-font-family, sans-serif); font-size: 13px; }
h1 { font-size: 15px; margin: 0 0 2px; font-weight: 600; }
.sub { color: var(--muted); font-size: 12px; margin-bottom: 12px; }
.state { display: inline-block; padding: 1px 7px; border: 1px solid var(--border); border-radius: 10px; font-size: 11px; margin-left: 8px; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 8px; margin-bottom: 14px; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 8px 10px; }
.card .k { color: var(--muted); font-size: 11px; margin-bottom: 4px; }
.card .v { font-size: 16px; font-variant-numeric: tabular-nums; }
.chartbox { position: relative; background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 8px; }
canvas { display: block; width: 100%; height: 300px; cursor: crosshair; }
.legend { display: flex; gap: 16px; color: var(--muted); font-size: 11px; margin: 6px 0 0; flex-wrap: wrap; }
.legend i { display: inline-block; width: 14px; height: 2px; vertical-align: middle; margin-right: 5px; }
#tip { position: absolute; pointer-events: none; white-space: pre-wrap; max-width: calc(100% - 8px);
       background: var(--vscode-editorHoverWidget-background, #2b2b2b);
       border: 1px solid var(--border); border-radius: 4px; padding: 6px 8px; font-size: 11px; line-height: 1.5; display: none; z-index: 5; }
.hist { margin-top: 12px; color: var(--muted); font-size: 11px; line-height: 1.6; }
.hist b { color: var(--fg); font-weight: 600; }
.notice { color: var(--warn); font-size: 11px; margin-top: 8px; }
.err { color: var(--vscode-errorForeground, #f44); font-size: 12px; margin-bottom: 10px; }
details#settings { margin-top: 14px; border: 1px solid var(--border); border-radius: 6px; background: var(--panel); }
details#settings > summary { cursor: pointer; padding: 8px 12px; font-weight: 600; font-size: 12px; user-select: none; }
.settings-body { padding: 4px 12px 14px; border-top: 1px solid var(--border); }
.hint { color: var(--muted); font-size: 11px; margin: 8px 0 12px; line-height: 1.5; }
.field { display: grid; grid-template-columns: 220px 1fr; gap: 10px; align-items: start; padding: 7px 0; border-bottom: 1px solid var(--border); }
.field:last-child { border-bottom: none; }
.field > label { font-size: 12px; padding-top: 4px; }
.field .hintline { color: var(--muted); font-size: 11px; margin-top: 4px; line-height: 1.45; }
input[type="number"], select { background: var(--vscode-input-background, #313131); color: var(--vscode-input-foreground, #ccc);
  border: 1px solid var(--vscode-input-border, var(--border)); border-radius: 3px; padding: 4px 7px; font-size: 12px; font-family: inherit; }
input[type="number"] { width: 110px; }
input[type="checkbox"] { accent-color: var(--accent); vertical-align: middle; margin-right: 6px; }
.checkline { display: inline-flex; align-items: center; font-size: 12px; margin: 3px 14px 3px 0; }
.checkgrid { display: flex; flex-wrap: wrap; max-width: 620px; }
.section-title { color: var(--fg); font-size: 12px; font-weight: 600; margin: 14px 0 8px; }
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
button { background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff);
  border: none; border-radius: 3px; padding: 5px 12px; font-size: 12px; font-family: inherit; cursor: pointer; }
button:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
button.secondary { background: var(--vscode-button-secondaryBackground, #3a3d41); color: var(--vscode-button-secondaryForeground, #fff); }
#settings-msg { font-size: 11px; margin-top: 10px; min-height: 14px; color: var(--muted); }
</style>
</head>
<body>
<h1><span id="panel-title">${L().panelTitle}</span><span class="state" id="state">${L().stateLabel.running}</span></h1>
<div class="sub" id="sub">${L().panelSubtitle}</div>
<div class="err" id="err" style="display:none"></div>
<div class="cards" id="cards"></div>
<div class="chartbox">
  <canvas id="chart"></canvas>
  <div id="tip"></div>
  <div class="legend" id="legend"></div>
</div>
<div class="notice" id="notice" style="display:none"></div>
<div class="hist" id="hist"></div>
<details id="settings">
  <summary id="settings-title"></summary>
  <div class="settings-body">
    <div class="hint" id="settings-hint"></div>
    <div id="settings-form"></div>
    <div class="section-title" id="commands-title"></div>
    <div class="buttons" id="command-buttons"></div>
    <div id="settings-msg"></div>
  </div>
</details>
<script nonce="${n}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
