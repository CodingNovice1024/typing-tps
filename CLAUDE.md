# AGENTS.md — TypingTPS

给 AI Coding Agent 读的项目 README。文中所有命令、路径、数量与标识符均来自本仓库代码与配置，未配置的工具会明确写出「未配置」。

## 1. 项目概述

TypingTPS 是一个纯本地运行的 VS Code 扩展：按随包分发的 DeepSeek 官方分词器（`tokenizer.json`，HF BPE）统计人的打字速度，单位为 `token/s`。状态栏显示最近 60 秒速度、CPM 与已打 token 数；Webview 面板显示 token 累计曲线与统计卡；会话可导出为 PNG 报告。

**技术栈：** TypeScript 5.6（`strict: true`）、VS Code Extension API（`engines.vscode: ^1.80.0`）、esbuild 0.25（双入口打包）、`@huggingface/tokenizers` 0.2.0（纯 JS 分词）、Canvas 2D（面板与 PNG 绘制）、Node 内置 `fs` + `zlib`（VSIX 打包）。扩展在 `onStartupFinished` 激活，运行期不发起网络请求、不接遥测、不持久化会话数据。

**仓库结构：**

```
typing-tps/
├── package.json / package.nls*.json  # 清单与中英文本地化文案
├── src/                             # 15 个 .ts；webview/panelMain.ts 为浏览器侧入口
├── media/                           # tokenizer.json、tokenizer_config.json、panel.js、icon.png
├── dist/                            # extension.js（构建产物，.gitignore 排除）
├── scripts/                         # pack.cjs（VSIX 打包）、zip.cjs（纯 Node ZIP writer）
├── tests/                           # selfcheck.ts 与 5 个 .cjs 测试脚本
├── docs/                            # 架构、编码规范、编程原则示例
├── licenses/@huggingface/tokenizers/LICENSE
├── README.md / README.en.md / CHANGELOG.md / LICENSE / THIRD-PARTY-NOTICES.md
└── AGENTS.md / CLAUDE.md            # 本文件与兼容软链接
```

## 2. 快速开始

| 操作 | 命令 |
|------|------|
| 安装依赖 | `npm install` |
| 启动扩展开发宿主 | 按 `F5`（`.vscode/launch.json` 的 `extensionHost` 配置，`preLaunchTask: "npm: build"`） |
| 构建 | `npm run build`（`esbuild.config.js` 双入口 + `tsc --noEmit`） |
| 代码格式化 | 项目未配置 formatter |
| 质量检查 | `npm run compile`（`tsc --noEmit`）；项目未配置 lint |
| 运行测试 | `npm test` |
| 生成安装包 | `npm run package`（`scripts/pack.cjs`，输出 `typing-tps-0.2.0.vsix`） |
| 安装扩展 | `code --install-extension typing-tps-0.2.0.vsix` |

`npm test` 依次执行 `tests/run.cjs`（逻辑自测）、`smoke.cjs`、`degrade.cjs`、`catalog.cjs`、`zip.cjs`。

## 3. 系统架构

### 模块分层

```
src/extension.ts          宿主入口：配置、会话、事件注册、刷新调度
├── config.ts / tokenizer.ts / export.ts / statusBar.ts / panel.ts   （import vscode）
├── locale.ts             界面语言解析：language 设置 → locale（Intl / LANG 兜底）
├── session.ts            Session 状态机 + ContributionBuffer（按文档隔离）
│   ├── timeline.ts       有效时间轴、曲线点、60s 滚动平均、抽稀
│   └── stats.ts          peakAndMin / averageSpeed / applyIdleTimeout
├── protocol.ts           控制流标识符唯一来源（MSG/CMD/STATE/CFG_KEY/FIELD…）
├── i18n.ts               用户可见文案唯一来源：英文 / 简体中文双 catalog，setLocale 切换
├── units.ts / types.ts   纯数值格式 / 共享纯类型
└── webview/panelMain.ts  Canvas 曲线、设置界面、PNG 渲染、交互
```

### 扩展贡献点

- 6 个命令 `typingTps.*`（`openPanel` / `start` / `stop` / `reset` / `export` / `toggleFreeze`），6 个设置键 `typingTps.*`（`activeThreshold` / `stopOn` / `excludeSaveWindow` / `exportFields` / `unitStyle` / `language`），1 个默认键位（`toggleFreeze`，Win/Linux `Ctrl+Alt+Shift+T`、macOS `Cmd+Alt+Shift+T`，`when: "editorTextFocus"`）。
- 宿主与 Webview 通过 `MSG` 的 8 个消息 type 通信；`LiveSnapshot` 是一次完整快照。设置写入走 `CONFIG_KEYS` 白名单，命令按钮走由 `i18n.commandButtons` 派生的 `PANEL_COMMANDS`。
- 本项目不是 REST / GraphQL 服务，没有服务端 API、认证或错误码表。
- `package.nls.json`（英文默认）与 `package.nls.zh-cn.json`（简体中文）由 VS Code 显示语言选择；`typingTps.language` 只控制扩展内界面文案，不影响清单文案。

### 数据流与状态

`onDidChangeTextDocument` → `isCountableDocument`（仅 `file` / `untitled`）→ 保存窗口与会话态判定 → `Session.recordChange`（`Timeline.advance` 心跳 + `ContributionBuffer.applyChange`）→ `scheduleCommit`（120ms，≥10 万字符时 300ms）→ `tokenizer.encode(session.text)` → `Session.commit` 或 `hold` → `Timeline.pushPoint` → `refresh`。

会话状态三态：`running` / `frozen` / `stopped`。`stopped` 在 `stopOn = onSave` 且 `onWillSave` 的 `reason === TextDocumentSaveReason.Manual` 时进入，下一次可计入变更自动开新会话。`refresh()` 为事件驱动 + 空闲边界调度，不是固定频率轮询。

> 详细架构 → 见 `docs/ARCHITECTURE.md`

## 4. 代码规范与编程原则

### 代码规范

> 本项目编码规范（从 15 个源文件实测分析）→ 见 `docs/CODING_STYLE.md`

分层硬约束：`src/protocol.ts` 只放控制流标识符且不含 UI 文案、不 import `vscode`；`src/i18n.ts` 是用户可见文案唯一来源（两套 catalog 由 `setLocale` 切换）；`src/types.ts` 不 import `vscode`；`src/locale.ts` 负责语言解析；`tests/catalog.cjs` 静态检查前两条。

### 通用约定

- **Lint 规则：** 项目未配置 lint；`npm run compile` 提供 `tsc --noEmit` 类型检查。
- **Git 提交：** 本仓库未配置提交钩子或 commitlint；提交信息建议遵循 Conventional Commits。

### 编程原则

> 原则正文来源：[andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills)；示例见 `docs/programming-principles-examples.md`。

Behavioral guidelines to reduce common LLM coding mistakes.

**权衡：** 这些指导原则倾向于谨慎而非速度。对于琐碎的任务，请自行判断。

#### 编码前先思考

不要妄下断言。不要掩饰困惑。坦诚地权衡利弊。

实施前：

- 明确陈述你的假设。如有疑问，请提出。
- 如果存在多种解释，请全部列出——不要静默选择。
- 如果有更简单的方法，请指出来。必要时坚持己见。
- 如果有不清楚的地方，停下来。说出让你困惑的地方。然后提问。

#### 简单至上

用最少的代码解决问题。不要进行任何推测。

- 不添加超出要求的功能。
- 不为一次性代码创建抽象。
- 不提供任何未被请求的「灵活性」或「可配置性」。
- 对不可能出现的情况，不做错误处理。
- 如果你写了 200 行而 50 行就能写完，那就重写。
- 问自己：「一位资深工程师会认为这过于复杂吗？」如果答案是肯定的，简化它。

#### 手术式改动

只碰你必须碰的东西。只收拾你自己的烂摊子。

编辑现有代码时：

- 不要「改进」相邻的代码、注释或格式。
- 不要重构没有问题的代码。
- 匹配既有风格，即使你的做法不同。
- 如果发现无关的死代码，指出来——不要删除它。

当你的更改产生了孤儿代码时：

- 删除因你的修改而不再使用的导入项/变量/函数。
- 除非被要求，否则不要删除已有的死代码。

**测试标准：** 每一行修改后的代码都应该能直接追溯到用户的请求。

#### 目标驱动型执行

定义成功标准。循环迭代直到验证通过。

将任务转化为可验证的目标：

- 「添加校验」→「编写无效输入的测试，然后让它们通过」
- 「修 bug」→「编写能复现 bug 的测试，然后让它通过」
- 「重构 X」→「确保重构前后测试均通过」

对于多步骤任务，简要说明计划：

1. [步骤] → verify: [检查点]
2. [步骤] → verify: [检查点]
3. [步骤] → verify: [检查点]

明确的成功标准让你能独立迭代。模糊的标准（「能跑就行」）则需要反复澄清。

## 5. 本地开发及验证

「改 → 构建 → 启动 → 验证」闭环，全部命令均为 `package.json` 中实际存在的脚本或 `.vscode/` 中实际存在的配置：

```bash
# 1. 改代码：src/*.ts（文案改 src/i18n.ts，标识符改 src/protocol.ts）
# 2. 类型检查（项目未配置 formatter / lint）
npm run compile
# 3. 构建双入口产物
npm run build
# 4. 启动扩展开发宿主
#    在 VS Code 中按 F5，使用 .vscode/launch.json 的「运行扩展」配置
# 5. 验证
npm test
npm run package
```

`npm test` 覆盖 175 项逻辑自测、45 项宿主冒烟、8 项降级冒烟、4 项文案 SSOT 覆盖率、13 项 ZIP 自测。扩展宿主内的实际观感、Canvas 导出 PNG 与快捷键手感不在自动化测试覆盖范围内，需在 Extension Development Host 手工确认。

## 6. 文档导航

| 文档 | 路径 | 说明 |
|------|------|------|
| 项目说明 | `README.md` | 中文使用说明：安装、设置项、命令与统计口径 |
| 英文说明 | `README.en.md` | 英文使用说明；与中文版顶部互指的语言切换链接均为 GitHub 绝对 URL，不随 `.vsix` 分发 |
| 更新日志 | `CHANGELOG.md` | 自 0.2.0 起中英双语；`0.1.0` 首个公开版本的历史条目保持原文 |
| 架构设计 | `docs/ARCHITECTURE.md` | 运行形态、模块分层、数据流、状态机、打包 |
| 编码规范 | `docs/CODING_STYLE.md` | 从源码实测的命名、排版、注释、错误处理约定 |
| 编程原则示例 | `docs/programming-principles-examples.md` | 第 4 章四条原则的正反示例 |
| 第三方声明 | `THIRD-PARTY-NOTICES.md` | `@huggingface/tokenizers` 与 DeepSeek 分词器文件来源 |
| 许可 | `LICENSE` / `licenses/@huggingface/tokenizers/LICENSE` | 本仓库 MIT / 上游 Apache-2.0 |

本仓库没有 API 文档、部署指南或故障排查文档。
