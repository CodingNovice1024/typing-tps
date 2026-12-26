# 编码规范

> 依据：`src/` 下 15 个 TypeScript 文件、共 2545 行非空代码的抽样分析；`tsconfig.json`、`esbuild.config.js`、`package.json`。
> 项目未配置 formatter 或 lint 工具，本文件是实测约定，不是外部风格指南的转述。

## 1. 语言与编译约束

- TypeScript `strict: true`（`tsconfig.json`），`target`/`lib` 为 ES2022，`module: ESNext`、`moduleResolution: Bundler`、`noEmit: true`。
- `types: ["vscode", "node"]`；`resolveJsonModule`、`esModuleInterop`、`skipLibCheck`、`forceConsistentCasingInFileNames` 开启；`noUnusedLocals` / `noUnusedParameters` 关闭。
- `include` 仅 `src/**/*.ts` 与 `tests/**/*.ts`。
- 扩展宿主产物由 esbuild 打包为 CJS（`platform: node`、`target: node18`、`external: ['vscode']`）；Webview 产物为浏览器 IIFE（`platform: browser`、`target: es2020`）。两者都 `bundle: true`、`sourcemap: false`、`minify: false`。

## 2. 分层约束（最硬的规则）

| 文件 | 职责 | 禁止 |
|---|---|---|
| `src/protocol.ts` | 控制流标识符唯一来源：`MSG`、`CMD`、`STATE`、`STOP_ON`、`UNIT_STYLE`、`CONFIG_SECTION`、`CFG_KEY`、`FIELD`、`DEFAULT_EXPORT_FIELDS`、`EXPORT_FIELD_OPTIONS`、`LANGUAGE`、`LOCALE`、`CONFIG_KEYS` | 不含用户可见文案、不 import `vscode` |
| `src/i18n.ts` | message catalog / 所有用户可见文案的唯一来源：英文与简体中文两套 `Strings`，`setLocale` 切换 | 其他 `src/` 文件不得出现中文 UI 字面量 |
| `src/locale.ts` | 界面语言解析：`resolveLocale` / `isChineseLocale` / `systemLocale` | 不含用户可见文案、不 import `vscode` |
| `src/units.ts` | 纯数值格式：`formatSpeed` / `formatCpm` / `formatCount` / `formatDuration` / `wallClock` | 不含用户可见文案 |
| `src/types.ts` | 全项目共享纯类型 | 不得 import `vscode`，以便 Webview 与单测复用 |

`tests/catalog.cjs` 做静态检查：除 `src/i18n.ts` 外，`src/` 下不得出现用户可见的中文字符串字面量（注释允许），检查协议值不散落，并检查 `i18n.ts` 的导出全部被引用。

## 3. 命名约定（实测）

- 文件名：小写驼峰，如 `statusBar.ts`、`panelMain.ts`、`protocol.ts`；目录 `src/webview/` 单独放浏览器侧入口。
- 类 / 接口：大驼峰 — `Session`、`Timeline`、`ContributionBuffer`、`StatusBar`、`Panel`、`TokenizerService`、`LiveSnapshot`、`CurvePoint`、`ThresholdChange`、`FreezeSegment`、`ConfigView`、`ChangeEventLike`、`EncodeResult`、`Rect`。
- 函数：小驼峰 — `readConfig`、`configView`、`writeConfigValue`、`createTokenizer`、`onDidChange`、`scheduleCommit`、`peakAndMin`、`applyIdleTimeout`、`renderExportPng`、`syncAutoFollowOnFullRange`。
- 常量：`UPPER_SNAKE_CASE` — `TERM_TOKEN`、`LOCALE_TAG`、`PANEL_TITLE`、`SLOW_MODE_HINT`、`DEFAULT_EXPORT_FIELDS`、`EXPORT_FIELD_OPTIONS`、`CONFIG_KEYS`、`SAVE_WINDOW_TIMEOUT_MS`、`DEBOUNCE_MS`、`SLOW_DEBOUNCE_MS`、`SLOW_TEXT_CHARS`、`LANGUAGE`、`LOCALE` 等常量对象。
- 常量对象：`MSG` / `CMD` / `STATE` / `STOP_ON` / `UNIT_STYLE` / `CFG_KEY` / `FIELD` / `LANGUAGE` / `LOCALE` 全部 `as const`（9 处），派生类型用 `typeof X[keyof typeof X]`。

## 4. 排版与语法风格（实测）

- 缩进 2 空格：非空行中 1102 行为 2 空格、595 行 4 空格、190 行 6 空格（后续为嵌套层级）。
- 字符串优先单引号（842 个 `'` vs 200 个 `"`），模板字符串用反引号（126 个）；语句以分号结尾（1069 行）。
- 导入用 `import ... from '...'`；纯类型导入单独一行 `import type { ... } from './types'`（12 行）；`vscode` 通过 `import * as vscode from 'vscode'`（5 个宿主侧文件）。
- 只读数据用 `readonly` 或 `readonly string[]`（16 处），例如 `DEFAULT_EXPORT_FIELDS`、`EXPORT_FIELD_OPTIONS`、`CONFIG_KEYS`。

## 5. 注释与错误处理（实测）

- 模块/类/关键函数用 `/** ... */` JSDoc 说明职责与口径（118 处 `/**`）；行内 `//` 解释「为什么」而非「做什么」（50 行）。
- 错误描述统一为 `err instanceof Error ? err.message : String(err)`（4 处），`tokenizer.ts` 抽成 `describe(err)`；错误以数据（`error` 字段）或 VSCode 消息呈现，不向 UI 抛裸异常。
- 异步边界用 `void` 显式标记不等待的调用，如 `void savePng(...)`、`void loadTokenizer(context)`。

## 6. 测试文件约定

- `tests/*.cjs` 为 CommonJS Node 脚本，`tests/selfcheck.ts` 为 TypeScript 逻辑自测；`tests/run.cjs` 用 esbuild 编译自测产物后由 `npm test` 串起 5 组测试。
- 冒烟测试用最小化的假 `vscode` API 真实加载 `dist/extension.js`，不在源码里塞测试专用分支。
- 统计卡目录 `cardCatalog` 由面板与导出图共用，改文案或字段只需改一处。

## 7. 改动时的检查清单

1. 改文案 → 只改 `src/i18n.ts`；改标识符 → 只改 `src/protocol.ts`。
2. `npm run build` 通过（esbuild 双入口 + `tsc --noEmit`）。
3. `npm test` 通过，尤其 `tests/catalog.cjs` 的 SSOT 覆盖率检查。
4. 涉及打包 → `npm run package` 后确认 `typing-tps-0.2.0.vsix` 结构。
