# 系统架构

> 依据为 `src/` 全部 15 个 TypeScript 文件的 import 关系、导出符号、`extension.ts` 的事件注册，以及 `scripts/pack.cjs` 的打包清单。

## 1. 运行形态

VS Code 扩展，扩展 ID `codingnovice1024.typing-tps`，`main` 为 `dist/extension.js`，`activationEvents: ["onStartupFinished"]`。运行期无网络请求、无遥测、无状态持久化（会话只在内存）。

两个构建产物（`esbuild.config.js`）：

| 产物 | 入口 | 运行环境 |
|---|---|---|
| `dist/extension.js` | `src/extension.ts` | 扩展宿主（Node/Electron，CJS，`vscode` 为 external） |
| `media/panel.js` | `src/webview/panelMain.ts` | Webview 浏览器（IIFE），由 `panel.ts` 注入 HTML |

`@huggingface/tokenizers` 打进宿主 bundle；`media/tokenizer.json` 与 `media/tokenizer_config.json` 随 `.vsix` 分发，由 `extensionUri` + `workspace.fs` 读取。

## 2. 模块分层

```
src/extension.ts          宿主入口：配置、会话、事件注册、刷新调度
├── config.ts             读 6 个设置项 / 写用户级设置（键白名单 + 值校验）
├── tokenizer.ts          createTokenizer：纯 JS 编码，返回 EncodeResult
├── session.ts            Session 状态机 + ContributionBuffer（按文档隔离）
│   ├── timeline.ts       Timeline：有效时间轴、曲线点、60s 滚动平均、抽稀
│   └── stats.ts          peakAndMin / averageSpeed / applyIdleTimeout
├── statusBar.ts          状态栏 item，读 i18n 的 statusBarText / statusBarTooltip
├── panel.ts              WebviewPanel 生命周期、HTML、消息转发
├── export.ts             data URL → 保存对话框 → workspace.fs.writeFile
├── protocol.ts           控制流标识符唯一来源（不依赖 vscode）
├── locale.ts             界面语言解析：language 设置 → locale（vscode.env.language / Intl / LANG）
├── i18n.ts               用户可见文案唯一来源：英文 / 简体中文双 catalog，setLocale 切换
├── units.ts              纯数值格式
├── types.ts              共享纯类型（不 import vscode）
└── webview/panelMain.ts  Canvas 曲线、设置界面、PNG 渲染、交互
```

`protocol.ts`、`types.ts`、`i18n.ts`、`locale.ts`、`units.ts` 中，前四者被宿主与 Webview 共同引用（`locale.ts` 只由宿主侧 `config.ts` 使用，解析结果经 `ConfigView.locale` 传给 Webview）；`extension.ts` / `config.ts` / `export.ts` / `panel.ts` / `statusBar.ts` 5 个文件 import `vscode`。

## 3. 核心数据流

```
onDidChangeTextDocument
  → isCountableDocument（仅 file / untitled，排除 diff 特征 URI）
  → 保存窗口判定 → 会话态判定（stopped 开新会话 / frozen 恢复）
  → Session.recordChange：timeline.advance（心跳）+ ContributionBuffer.applyChange
  → scheduleCommit（120ms；≥10 万字符时 300ms）
  → commitOnce：tokenizer.encode(session.text) → Session.commit 或 hold
  → Timeline.pushPoint → refresh → statusBar.update + panel.update(MSG.UPDATE)
```

`Session.text` 把各文档的 `ContributionBuffer` 按首次贡献顺序拼接后整体编码；删字、撤销、重做使 `tokens` / `chars` 回落。`hold()` 在分词失败时不产生曲线点，时间轴与净贡献文本保留，恢复后一次 `commit` 补算。

`refresh()` 是事件驱动 + 空闲边界调度（`scheduleIdleRefresh`），不是固定 4Hz 轮询；会话范围结束时间由 Webview 侧每秒 O(1) 更新。

## 4. 状态机与保存窗口

`Session.state` 三态（`protocol.ts` 的 `STATE`）：`running` / `frozen` / `stopped`。

- `frozen`：`commandToggleFreeze` 或第一次新输入退出；`Session.endFreeze` 用 `Timeline.markGap` 把定格时长排除在总用时之外，记录 `FreezeSegment`。
- `stopped`：`stopOn = onSave` 时 `onWillSave` 且 `reason === TextDocumentSaveReason.Manual` 触发；下一次可计入变更自动 `newSession`。
- 保存窗口：`onWillSave` 开启，`onDidSave` 在 `saveWindowPending` 清空后关闭，或 500ms 超时兜底；`excludeSaveWindow = true` 时窗口内变更丢弃，`false` 时按普通输入计入（但 `stopped` / `frozen` 态仍丢弃）。`isAutoSave` 用 `files.autoSave` 判断，自动保存不停止会话。

## 5. Webview 与宿主的消息协议

`MSG`（`protocol.ts`）定义 8 个消息 type：宿主→Webview 为 `UPDATE` / `REQUEST_EXPORT` / `CONFIG_REJECTED`；Webview→宿主为 `READY` / `EXPORT_PNG` / `EXPORT_FAILED` / `SET_CONFIG` / `RUN_COMMAND`。

`LiveSnapshot` 是一次完整快照：状态、读数、曲线点、阈值变更史、定格段、峰值/谷值、分词器状态等。`ConfigView` 另带 `language` 与解析后的 `locale`；Webview 检测到 `locale` 变化时重建设置表单与静态文案，宿主检测到变化时重建面板 HTML。`panel.ts` 缓存最后一次快照与配置，`onReady` 时补发；`requestExport` 在面板未就绪时排队。

设置界面写入由 `protocol.ts` 的 `CONFIG_KEYS` 白名单把关，`config.ts` 的 `writeConfigValue` 执行值校验与越界钳制；命令按钮由 `extension.ts` 的 `PANEL_COMMANDS`（从 `i18n.commandButtons` 派生，5 项）白名单把关。

## 6. 打包

`scripts/pack.cjs` 用白名单 `files` 组装 `.vsix`，`scripts/zip.cjs` 用 Node 内置 `fs` + `zlib` 生成标准 ZIP（固定 DOS 时间戳、按名称排序，产物可复现）。`extension.vsixmanifest` 由 `package.json` / `package.nls.json` 派生，`LocalizedLanguages` 由仓库内实际的 `package.nls.<locale>.json` 文件推导；声明 `icon` 时校验图标在清单内，并写 `<Icon>` 与 `Microsoft.VisualStudio.Services.Icons.Default` Asset。

随包内容：`package.json`、`package.nls.json`、`package.nls.zh-cn.json`、`README.md`、`CHANGELOG.md`、`LICENSE`、`THIRD-PARTY-NOTICES.md`、`licenses/@huggingface/tokenizers/LICENSE`、`dist/extension.js`、`media/tokenizer.json`、`media/tokenizer_config.json`、`media/panel.js`、`media/icon.png`。`AGENTS.md`、`CLAUDE.md`、`README.en.md`、`docs/`、`src/`、`tests/` 不进包（英文 README 只留在 GitHub 仓库供阅读）。
