# TypingTPS

简体中文 · [English](https://github.com/CodingNovice1024/typing-tps/blob/main/README.en.md)

TypingTPS = Typing + TPS（tokens per second，即 token/s）：按 DeepSeek 官方分词器实时统计你的打字速度，含 CPM、token 累计曲线与停顿剔除。

[![License](https://img.shields.io/github/license/CodingNovice1024/typing-tps)](LICENSE)
[![Stars](https://img.shields.io/github/stars/CodingNovice1024/typing-tps)](https://github.com/CodingNovice1024/typing-tps/stargazers)
[![Forks](https://img.shields.io/github/forks/CodingNovice1024/typing-tps)](https://github.com/CodingNovice1024/typing-tps/network/members)
[![Issues](https://img.shields.io/github/issues/CodingNovice1024/typing-tps)](https://github.com/CodingNovice1024/typing-tps/issues)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.80.0-blue)](https://code.visualstudio.com/)

一个纯本地运行的 VS Code 扩展：测的是人的打字速度，单位却和 AI 吐字一样是 `token/s`。状态栏显示最近 60 秒的速度、CPM 与已打字数；Webview 面板显示 token 累计曲线、总用时与平均速度；整段会话可导出为 PNG 报告。

扩展 ID 为 `codingnovice1024.typing-tps`，版本 `0.2.0`，要求 VS Code `^1.80.0`，在 `onStartupFinished` 时激活。运行期不发起网络请求，不接遥测，会话数据只驻留内存。

---

## Features

- ✨ **官方分词器口径**：随包分发 `tokenizer.json`（HF BPE，128000 词表 / 127741 merges / 1283 added tokens）与 `tokenizer_config.json`，由纯 JS `@huggingface/tokenizers` 在扩展宿主内编码，不依赖本机 Python 环境。
- 🚀 **状态栏三项**：`⌨ 12.34 token/s · 320 CPM · 1,284 token`。平时显示 `⌨ ` 前缀，停止定格换 `⏸ `、手动定格换 `❄ `，三者互斥。速率 2 位小数、CPM 取整、计数千分位；hover 补总用时、平均速度、活跃阈值与会话开始时间。
- 🔒 **净增量法**：只统计本次会话输入且当前仍存在的文本，每次变更后整体重新分词；删字、撤销、重做会让计数与曲线回落，打开已有文件的内容一律不计入。各文档的贡献缓冲区彼此隔离。
- 📦 **有效时间轴**：相邻两次输入的间隔超过活跃阈值时整段不计入总用时。阈值可在 `0–60` 秒间调整，`0` 表示停顿也计时。曲线横轴即累计有效时间。
- 📊 **同窗口的 CPM 与速度**：二者取自同一个最近 60 秒窗口、同一个分母；删字把窗口增量减到 0 时显示 `0.00` / `0`，不出现负号。
- ⌨️ **Ctrl+V 计入是刻意设计，不是 bug**：对比 AI，粘贴本来就是我们特有的技能。粘贴整段一次性计入、不做平滑，会瞬时抬高读数并在曲线上留下陡峭台阶——这是 feature。
- ❄️ **手动定格**：`Ctrl+Alt+Shift+T`（macOS `Cmd+Alt+Shift+T`）冻结全部读数，新输入或再按一次恢复；定格期间的时间一律不计入总用时。
- 🛠️ **面板内设置**：6 个设置项的可视化表单与 5 个命令按钮，改动即时写入用户级设置。
- 🌐 **中英文界面**：`typingTps.language` 默认 `auto`，按 VS Code 显示语言（默认跟随系统）选择中文或英文；其他语言或无法判断时用英文，也可手动固定为 `en` / `zh-cn`。
- 🖼️ **导出 PNG 报告**：完整曲线、最高 / 最低 / 平均速度、总用时、总 token 数、活跃阈值及变更史。

---

## Installation

```bash
code --install-extension typing-tps-0.2.0.vsix
```

也可在扩展面板 `⋯` → **Install from VSIX…** 选择 `.vsix` 文件。发布包通过仓库手动分发，不发布到扩展市场。

从源码构建（`package.json` 中的 scripts）：

```bash
npm install
npm run build      # esbuild 双入口打包 + tsc --noEmit 类型检查
npm test           # 逻辑自测 / 宿主冒烟 / 降级冒烟 / 文案覆盖 / ZIP 自测
npm run package    # 生成 typing-tps-0.2.0.vsix
```

`npm run package` 由 `scripts/pack.cjs` 调用 `scripts/zip.cjs`，用 Node 内置 `fs` + `zlib` 生成标准 ZIP，不调用系统 `zip`，Windows 原生 PowerShell / CMD 同样可用；固定时间戳与排序使同一输入产出逐字节一致。

---

## Usage

1. 打开任意普通文本文件开始打字。会话在扩展激活时创建，**第一次可计入的文档变更**开始累计读数，无需手动开启。
2. 点击状态栏（或运行 `TypingTPS: Open Typing Speed Panel`）打开面板查看曲线。
3. 按 **Ctrl+S** 默认**停止并定格**本次会话；之后再打字会自动开启全新会话。
4. 想临时离开又不结束会话：按 **Ctrl+Alt+Shift+T**（macOS `Cmd+Alt+Shift+T`）手动定格，再按一次或继续输入即恢复。
5. 面板底部展开「**设置**」，可直接修改设置项或点按钮执行命令。

### 状态栏

```
⌨ 12.34 token/s · 320 CPM · 1,284 token
```

- 停顿超过活跃阈值、或删字把窗口增量减到 0 时：`⌨ 0.00 token/s · 0 CPM · 1,284 token`
- 前缀三态互斥：运行中 `⌨ `、停止定格 `⏸ `、手动定格 `❄ `，不会同时出现，切换语言不影响前缀。
- hover 显示总用时（`mm:ss.s`）、平均速度、当前活跃阈值（`0s` 显示为「关闭」）与会话开始时间，并标注「最近 60 秒平均」。以上括号内的中文文案在英文界面下换成对应英文，数值格式不变。

### 面板与导出 PNG

面板用 Canvas 自绘，不引图表库：主曲线是 token 累计值（含回落、瞬时斜率可为负），叠加一条 60s 平均细线（右轴），阈值变更处画竖线；曲线上不标注手动定格段，且绘制一律裁剪到绘图区。支持 hover 查看该点时刻、累计数量与此刻速度（浮层始终钳在画布内）、滚轮缩放、拖拽平移、双击恢复自动跟随，跟随 VS Code 明暗主题。缩放视图贴着数据末端时随实时数据向右推进；拖到历史区间时视图固定；缩小到整段（`T=0.0 → 最新 s`）时自动回到整段跟随。

`TypingTPS: Export Session Report (PNG)` 会弹出保存对话框，默认文件名 `typing-tps-YYYYMMDD-HHmmss.png`，默认目录为工作区根（无工作区则用户主目录）。图片为 2 倍像素密度，包含：

- 页眉标题与会话起止时间（纯静态报告，不带运行状态字样）
- 完整曲线 + 60s 平均细线 + 阈值变更竖线，曲线顶部带**图例条**标明主曲线（左轴）、60s 平均细线（右轴）与阈值变更；不含手动定格段标注
- 最高打字速度、最低打字速度（0 token/s 以上）、平均 `token/s`、总用时、总 token 数、当前活跃阈值（统计卡文字随界面语言切换）
- 活跃阈值变更史（初始值 + 每次变更值 + 时间点）
- 画布高度按统计卡数量与变更史行数动态计算

最高 / 最低均取自完整采样序列的 **60s 滚动平均** (`rolling60`)；曲线上叠加的 60s 平均细线绘制的是同一指标在绘图点上的取值。其中最高含粘贴尖峰、不裁切；最低取严格大于 0 的最小值，全为 0 时显示 `—`。图脚注明「最高 / 最低取自 60s 滚动平均序列；平均 … = 总 token 数 / 总用时」，与「平均」的口径分开说明。

### 手动定格（`❄`）

和「停顿剔除」不同，它是主动宣告「我不在打字」；和「停止」不同，它不结束会话。按下后全部读数冻结，时间轴停止推进，定格期间的时间一律不计入总用时（优先级高于 `activeThreshold = 0`）。恢复方式为第一次新的可计入输入，或再按一次快捷键；恢复的那一次输入正常计入 token / 字符并刷新窗口，但它与上次输入之间的整段间隔不贡献时间。优先级：保存静默窗口 > 手动定格；`stopOn = onSave` 时按 Ctrl+S 是停止优先，会结束会话并清除定格状态。定格次数与总时长可通过 `typingTps.exportFields` 的 `freezeCount` / `freezeDuration` 进入统计卡。

---

## 命令、设置与导出字段

### 命令

| 命令 ID | 命令面板标题 |
|---|---|
| `typingTps.openPanel` | TypingTPS: Open Typing Speed Panel |
| `typingTps.start` | TypingTPS: Start Measuring |
| `typingTps.stop` | TypingTPS: Stop Measuring |
| `typingTps.reset` | TypingTPS: Reset Session |
| `typingTps.export` | TypingTPS: Export Session Report (PNG) |
| `typingTps.toggleFreeze` | TypingTPS: Freeze / Resume |

命令面板标题由 VS Code 的本地化机制读取 `package.nls.json`（默认英文）；安装中文语言包时改读 `package.nls.zh-cn.json`，显示中文标题。这部分由 VS Code 显示语言决定，不受 `typingTps.language` 控制；扩展内的状态栏、面板、设置界面与导出图文案则由 `typingTps.language` 切换。

只有 `typingTps.toggleFreeze` 有默认键位（Win/Linux `Ctrl+Alt+Shift+T`、macOS `Cmd+Alt+Shift+T`，`when: "editorTextFocus"`）。面板「设置」区的**操作**里有 5 个命令按钮：开始统计、停止并定格、重置会话、导出 PNG、手动定格 / 恢复；点按钮与执行命令等价；按钮文字随界面语言切换。`typingTps.openPanel` 没有按钮，由状态栏点击与命令面板承担。

自定义键位（`keybindings.json`），例如把停止绑到 `Ctrl+Alt+S`、并解绑自带的定格键：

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

`keybindings.json` 中的自定义绑定优先于扩展贡献的默认键位；前面示例也展示了用 `-typingTps.toggleFreeze` 解绑默认键的写法。

### 设置项

统一前缀 `typingTps.*`，全部热更新、只对之后生效、不回溯。

| 设置 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `typingTps.activeThreshold` | number | `3.0` | 活跃时长阈值，单位秒，范围 `0–60`（含端点）。相邻两次输入间隔超过它时**整段**不计入总用时（不是只扣超出部分）。设为 `0` 表示关闭自动剔除：停顿全部计入总用时，但「最后一次输入 → 停止」尾段仍不计 |
| `typingTps.stopOn` | enum | `"onSave"` | `"onSave"` = 手动保存（Ctrl+S）时停止并定格；`"manual"` = 只认命令或自定义快捷键。自动保存不会触发停止 |
| `typingTps.excludeSaveWindow` | boolean | `true` | 保存时格式化变更是否计入。勾选（默认）= 排除保存窗口内的文档变更（formatOnSave、codeActionsOnSave、LSP 保存修复等）；取消勾选 = 这些变更按普通输入计入 token 与曲线。窗口为保存前事件 → 保存后事件（或 500ms 超时兜底）。注意 `stopOn = onSave` 时 Ctrl+S 会先定格会话，此时窗口内变更仍不计入，需把停止条件设为 `manual`；停止 / 手动定格状态下窗口内变更一律丢弃，不改定格读数、不误开新会话 |
| `typingTps.unitStyle` | enum | `"token"` | `"token"` 显示 `token/s` / `token`，`"tok"` 显示 `tok/s` / `tok`。只影响作为单位出现的位置；中文叙述里把 token 当名词用的地方（比如「总 token 数」「累计 token」）始终保持 `token`。`tok` 不因数量变复数，`CPM` 恒为 `CPM` |
| `typingTps.exportFields` | string[] | 6 项 | 面板与导出 PNG 统计卡字段，可选 9 项，见下表 |
| `typingTps.language` | enum | `"auto"` | 界面语言。`"auto"` = 跟随 VS Code 显示语言（默认跟随系统语言，取不到时回退运行时 locale），只有中文用中文、其他语言或无法判断时用英文；`"en"` = 英文；`"zh-cn"` = 简体中文。切换即时生效，不重置会话、不回溯已记录数据 |

阈值每次改动都会记进会话历史，导出 PNG 时逐条列出初始值、每次变更值与发生时间点（活跃时间轴位置 `T=xx.x s` + 墙钟 `HH:MM:SS`），中途改成 `0s` 也照实记录。

**设置界面**：面板（点击状态栏打开）底部有可展开的「设置」区。6 个设置项各有控件，改动立即写入用户级设置（`ConfigurationTarget.Global`）；面板由宿主刷新消息回填最新值，回填时跳过当前获得焦点的控件，不会打断正在编辑的控件。写入有键白名单与值校验，非法值会被拒绝并提示；命令按钮走命令白名单。设置界面只是另一条入口：命令面板、`settings.json`、快捷键与它读写的是同一批配置。

### 导出字段

`typingTps.exportFields` 可用 9 项，默认勾选前 6 项：

| 字段键 | 复选框名称 | 默认 |
|---|---|---|
| `peakSpeed` | 最高打字速度 | ✓ |
| `minSpeed` | 最低打字速度 | ✓ |
| `avgTokenPerSec` | 平均速度 | ✓ |
| `totalDuration` | 总用时 | ✓ |
| `totalTokens` | 总 token 数 | ✓ |
| `activeThresholdHistory` | 当前活跃阈值 | ✓ |
| `freezeCount` | 手动定格次数 | — |
| `freezeDuration` | 定格总时长 | — |
| `formattingIncluded` | 保存时格式化变更 | — |

`formattingIncluded` 只记录导出那一刻的开关状态（`计入` / `已排除`，英文界面为 `Included` / `Excluded`），不统计次数或 token、不影响时间轴与曲线。取消全部勾选是合法配置：面板与导出图会显示「没有勾选统计项，可在「设置」里勾选」（英文为 `No stats selected — check them in Settings`），不会悄悄回落成默认 6 项。字段只增不改版式骨架。

---

## 统计口径

下表中 `C(t)` 为累计 token 数、`Ch(t)` 为累计 Unicode 码点数、`T_active(t)` 为累计有效秒数。

| 量 | 定义 |
|---|---|
| 已打 token 数 | 净增量法：会话内输入且当前仍存在的文本，按文档分别缓存后拼接、整体 `encode`。删字、撤销、重做都会让计数回落 |
| 打字速度 | `max(0, C(t) − C(t−60)) / min(60, T_active(t))`，单位 `token/s`，保留 2 位小数。窗口增量减到 0 时钳零，不出现负号 |
| CPM | `60 × max(0, Ch(t) − Ch(t−60)) / min(60, T_active(t))`，与速度同窗口、同分母；字符按 Unicode 码点计（中文 1 字符、空格换行缩进各算 1），取整 |
| 总用时 | 累计有效时间：相邻两次输入间隔 `Δt ≤ 活跃阈值` 才累加 `Δt`，超过阈值则整段不计；首次输入前不计、最后一次输入到停止不计 |
| 平均速度 | 最终已打 token 数 / 总用时，2 位小数 |
| 曲线 | 纵轴为累计 token 数（删字回落），横轴为累计有效时间。曲线斜率是**瞬时值**（可为负）；状态栏与统计卡是 **60 秒平均**，两者分开呈现、互不冒充 |

阈值 `0` 时关闭自动剔除：所有相邻间隔照实累加，停顿自然拉低速度；但「最后一次输入 → 停止」尾段仍不计。

---

## 与官方分词器的口径说明

随包分发 `tokenizer.json`（HF BPE，128000 词表 / 127741 merges / 1283 added tokens）与 `tokenizer_config.json`（`LlamaTokenizerFast`、`add_bos_token = false`、`add_eos_token = false`、`model_max_length = 16384`）。扩展宿主内以纯 JS `@huggingface/tokenizers` 加载；据 [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)，已与官方 Python `tokenizers.encode(..., add_special_tokens=False)` 逐 token id 比对一致。

- **`add_special_tokens = false`**：不附加 BOS / EOS。
- **不截断**：忽略 `model_max_length`，打字统计不该截断。
- **added tokens 照实识别**：例如真敲出 `<｜begin▁of▁sentence｜>` 就算 1 个 token，不拦截、不作弊。
- **整体重算**：BPE 边界会因相邻字符变化而重排，所以每次变更都对「会话净贡献文本」整体编码，不做逐字加减。净贡献文本永不截断、不分片。
- **性能**：计时与分词解耦，心跳不节流；重分词默认 120ms 合并，净贡献文本达到 10 万字符时延长到 300ms，并在面板提示「内容较长，统计可能变慢」。曲线同一 250ms 墙钟窗口内的点合并为末值，绘图点上限 2000、抽稀时保留拐点与回落点。
- **失败降级**：分词器加载或编码失败时，状态栏显示「分词器不可用」并带出真实失败原因、面板给出错误；时间轴继续推进、净贡献文本保留，但不更新 token 数、不产生曲线点（不留水平平台），恢复后一次补算，绝不静默丢数据。

---

## 边界行为

- 会话边界：每个 VS Code 窗口一份独立会话，跨文件累计；切文件 / 切标签 / 窗口失焦只算停顿、不结束会话。只统计 `file` / `untitled` 文档，diff 与内部只读视图按 URI 特征排除；输出、终端等非文本编辑器面板因 URI scheme 不匹配而不计入。
- 多个窗口互不干扰；会话数据只在内存、不持久化，关闭 VS Code 即丢失。
- 自动保存（`files.autoSave` 非 `off`）不停止会话；保存窗口内的变更是否计入由 `typingTps.excludeSaveWindow` 决定，且停止 / 手动定格状态下窗口内变更一律丢弃。
- Remote / SSH / WSL / Dev Container 可用：分词器随 `.vsix` 发布，由 `extensionUri` + `workspace.fs` 读取，不锁定扩展运行侧。
- VS Code 的文档变更事件分不清「键入 / 粘贴 / 格式化 / 扩展改写」，保存窗口外一律计入（零误杀）；撤销 / 重做作为普通文档变更参与净增量法，计数随结果回落。`TextDocumentSaveReason.Manual` 只用于判定手动保存是否停止会话。
- `activeThreshold` 越界会钳到 `0–60` 边界，非法枚举值回默认。
- 界面语言在运行时解析一次并随设置热更新：切换只改文案，不改数值格式、单位样式、时间轴、曲线与统计结果；`unitStyle` 与 `language` 相互独立。
- 保存窗口以 500ms 超时兜底；未触发 `onWillSave` 时由 `onDidSave` 补做停止判断，不回溯已定格数据；Save All 按文档集合计数，全部保存完成后才关窗口。

---

## 从源码构建与测试

`package.json` 的 scripts：`build`（`esbuild.config.js` 双入口打包 + `tsc --noEmit`）、`compile`、`watch`、`test`、`package` / `package:local`（`scripts/pack.cjs`）、`vscode:prepublish`。

`npm test` 依次执行：

| 测试 | 数量 |
|---|---|
| `tests/selfcheck.ts` 逻辑自测 | 175 |
| `tests/smoke.cjs` 宿主冒烟（假 vscode API 真实加载 `dist/extension.js`） | 45 |
| `tests/degrade.cjs` 分词失败降级冒烟 | 8 |
| `tests/catalog.cjs` 文案 SSOT 覆盖率检查 | 4 |
| `tests/zip.cjs` 纯 Node ZIP 自测 | 13 |

问题反馈：<https://github.com/CodingNovice1024/typing-tps/issues>。

---

## License

- 本仓库代码：**MIT**，见 [`LICENSE`](LICENSE)。
- 随 `.vsix` 分发的第三方许可全文：[`licenses/@huggingface/tokenizers/LICENSE`](licenses/@huggingface/tokenizers/LICENSE)（`@huggingface/tokenizers@0.2.0`，Apache-2.0），文件名与上游仓库一致、内容逐字未改；包内路径为 `extension/licenses/@huggingface/tokenizers/LICENSE`。
- 第三方组件许可与分词器来源说明见 [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)；DeepSeek 官方分词器文件来源为 <https://cdn.deepseek.com/api-docs/deepseek_v4_tokenizer.zip>。
- 卸载后无残留数据（会话不落盘）。

---

## Author

**CodingNovice1024** · <https://github.com/CodingNovice1024/typing-tps>
