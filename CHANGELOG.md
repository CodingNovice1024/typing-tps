# 更新日志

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
