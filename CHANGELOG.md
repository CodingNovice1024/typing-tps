# 更新日志 / Changelog

## 0.2.0

### 中文

交付 `typing-tps-0.2.0.vsix`。

**新增**

- 状态栏平时显示 `⌨ ` 前缀；停止定格为 `⏸ `、手动定格为 `❄ `，三种前缀互斥，不会同时出现。
- 中英文界面：新增 `typingTps.language`，取值 `auto`（默认）/ `en` / `zh-cn`。`auto` 优先取 VS Code 显示语言（默认跟随系统语言），取不到时回退运行时 locale（`Intl` 默认 locale，或 `LC_ALL` / `LC_MESSAGES` / `LANG` 环境变量）；只有中文使用中文，其他语言或无法判断时使用英文。
- 界面语言解析放在 `src/locale.ts`，`src/i18n.ts` 提供英文与简体中文两套 message catalog，由 `setLocale` 统一切换；状态栏 hover、面板标题与副标题、设置界面、命令按钮、图例、悬停读数、统计卡与导出 PNG 报告全部随之切换。切换只改文案，不重置会话、不回溯已记录数据、不影响数值格式与 `unitStyle`。
- 面板设置区新增「界面语言」下拉，共 6 个设置项；语言切换时宿主重建面板 HTML、Webview 重建设置表单并清除旧语言的悬停浮层与提示文字。
- 清单文案按 VS Code 本地化机制切换：`package.nls.json` 为英文默认，`package.nls.zh-cn.json` 为中文，二者由 VS Code 显示语言决定，不受 `typingTps.language` 控制。

**测试**

- `npm test` 覆盖 175 项逻辑自测、45 项宿主冒烟、8 项失败降级冒烟、4 项文案覆盖率检查、13 项 ZIP 自测；新增语言解析、英文 catalog、前缀互斥与语言设置写入 / 非法值拒绝的断言。

**文档**

- 新增 `README.en.md` 英文使用说明，`README.md` 顶部加语言切换链接；两份顶部的语言切换链接均用 GitHub 绝对 URL，包内 README 的链接同样可达。英文 README 只留在 GitHub 仓库，不随 `.vsix` 分发，中文 `README.md` 仍随包分发。
- 本文件从 0.2.0 起中英双语，历史条目不改。

### English

Delivers `typing-tps-0.2.0.vsix`.

**Added**

- The status bar normally shows the `⌨ ` prefix; `⏸ ` when stopped and `❄ ` when manually frozen. The three prefixes are mutually exclusive and never appear together.
- English and Chinese UI: added `typingTps.language` with values `auto` (default) / `en` / `zh-cn`. `auto` prefers the VS Code display language (which follows the system language by default), falling back to the runtime locale (`Intl` default locale, or the `LC_ALL` / `LC_MESSAGES` / `LANG` environment variables) when unavailable; only Chinese uses Chinese, and any other language or an undeterminable one uses English.
- Language resolution lives in `src/locale.ts`; `src/i18n.ts` provides English and Simplified Chinese message catalogs, switched from a single point via `setLocale`. The status bar tooltip, panel title and subtitle, settings UI, command buttons, legend, hover readouts, stat cards, and exported PNG report all switch with it. Switching changes text only: it does not reset the session, retroactively change recorded data, or affect number formats and `unitStyle`.
- The panel's settings section gains a "Language" dropdown, bringing the total to 6 settings. On a language switch the host rebuilds the panel HTML, and the Webview rebuilds the settings form and clears the previous language's hover tooltip and message text.
- Manifest text switches via VS Code's localization mechanism: `package.nls.json` is the English default and `package.nls.zh-cn.json` the Chinese variant, both chosen by the VS Code display language and not controlled by `typingTps.language`.

**Tests**

- `npm test` covers 175 logic self-tests, 45 host smoke tests, 8 failure-degradation smoke tests, 4 catalog coverage checks, and 13 ZIP self-tests; new assertions cover language resolution, the English catalog, prefix exclusivity, and language setting writes / rejection of invalid values.

**Docs**

- Added `README.en.md` (English usage guide) and a language-switch link at the top of `README.md`; both top-of-file language links use absolute GitHub URLs, so the link in the packaged README works too. The English README lives in the GitHub repository only and is not distributed with the `.vsix`, while the Chinese `README.md` still ships with the package.
- This file is bilingual from 0.2.0 onwards; historical entries are unchanged.

## 0.1.0

首个公开版本。交付 TypeScript 插件源码与可安装的 `typing-tps-0.1.0.vsix`，通过本仓库 / Releases 手动分发。

**功能**

- 按随包分发的 DeepSeek 官方分词器（`media/tokenizer.json`、`media/tokenizer_config.json`）离线统计打字速度，单位 `token/s`，保留 2 位小数；状态栏并列显示 CPM 与已打 token 数。
- 净增量法计数：删字、撤销、重做时计数实时回落；token 累计曲线按有效时间轴绘制，瞬时斜率可为负。
- 活跃时长剔除停顿（默认 3.0s，可调 `0–60s`，`0` 为关闭自动剔除）；总用时与平均速度按有效时间计算。
- 最近 60 秒首尾快照速度与同口径 CPM；窗口增量减到 0 时钳零显示。
- `Ctrl+V` 粘贴整段计入，不做平滑；与 AI 相比，粘贴是人的独有技能。
- Webview 面板：曲线、60s 平均细线、阈值变更竖线、悬停读数 / 缩放 / 平移、跟随明暗主题。
- 手动定格（`Ctrl+Alt+Shift+T`，macOS `Cmd+Alt+Shift+T`）：独立于停止，新输入或再按一次恢复，定格期间的时间不计入总用时。
- `Ctrl+S` 默认停止并定格；自动保存不触发停止。保存时格式化变更可通过 `typingTps.excludeSaveWindow` 选择是否计入。
- 单位样式可切换 `token` / `tok`：只在作为单位出现时生效，中文术语位保持 `token`。
- 导出会话报告 PNG：完整曲线、最高 / 最低 / 平均速度、总用时、总 token 数、活跃阈值及变更史；曲线顶部带图例条。`typingTps.exportFields` 的 `formattingIncluded` 在图中记录保存时格式化变更的开关状态。
- 面板「设置」界面：5 个设置项的可视化表单与 5 个命令按钮；写入与命令均走白名单校验。

**文档与许可**

- `README.md`：中文使用说明，含安装、设置项、命令、统计口径与分词器口径。
- `AGENTS.md`（6 章）供其他 AI Coding Agent 阅读，`CLAUDE.md` 为指向它的软链接；`docs/ARCHITECTURE.md`、`docs/CODING_STYLE.md`、`docs/programming-principles-examples.md` 分别覆盖架构、编码规范与编程原则示例。
- `THIRD-PARTY-NOTICES.md` 列明第三方组件与分词器文件来源；本仓库采用 MIT（`LICENSE`），随 `.vsix` 分发 `@huggingface/tokenizers` 的 Apache-2.0 许可全文（`licenses/@huggingface/tokenizers/LICENSE`）。
- 扩展图标为 `media/icon.png`（256×256 RGBA PNG）。

**工程与分发**

- `npm run package` 由 `scripts/pack.cjs` 离线组装标准 VSIX，`scripts/zip.cjs` 用 Node 内置 `fs` + `zlib` 生成 ZIP，Windows 原生命令行同样可用；固定时间戳与排序使同一输入产出逐字节一致。
- `npm test` 覆盖 131 项逻辑自测、38 项宿主冒烟、8 项失败降级冒烟、4 项文案覆盖率检查、13 项 ZIP 自测。
- 项目名 `TypingTPS`，内部标识符统一使用 `typingTps.*` 前缀；`engines.vscode` 为 `^1.80.0`。
- 不上架扩展市场；纯本地运行：不联网、不上传、不接遥测，会话数据只在内存、卸载后无残留。
