# 第三方声明

本扩展随 `.vsix` 分发以下第三方组件与资源文件。它们仅用于本地离线分词统计，不会触发任何网络请求。

## @huggingface/tokenizers

- 版本：`0.2.0`
- 许可：**Apache-2.0**
- 来源：<https://github.com/huggingface/tokenizers.js>（npm 包 `@huggingface/tokenizers@0.2.0`，其仓库根目录的 `LICENSE`）
- 用途：在 VSCode 扩展宿主（Node/Electron）内以纯 JS 加载 HF 格式的 `tokenizer.json` 并执行 BPE 编码，避免依赖用户本机 Python 环境或原生二进制模块。
- 该库被打进扩展 bundle；其 **Apache-2.0 许可全文随 `.vsix` 一起分发**，文件名与上游仓库一致（`LICENSE`），内容逐字未改：包内 `extension/licenses/@huggingface/tokenizers/LICENSE`，源码仓库内 `licenses/@huggingface/tokenizers/LICENSE`；路径用包名分层以标明归属，不与本仓库根目录下自己的 MIT `LICENSE` 混淆。

## DeepSeek 官方分词器文件

- 文件：`media/tokenizer.json`（HF BPE 格式，128000 词表 / 127741 merges / 1283 added tokens）、`media/tokenizer_config.json`
- 来源：<https://cdn.deepseek.com/api-docs/deepseek_v4_tokenizer.zip>，权利归原权利人所有。
- 用途：作为打字速度统计的唯一分词真源，随扩展打包以便完全离线运行。
- 口径：`add_special_tokens = false`、不附加 BOS / EOS、忽略 `model_max_length` 截断、added tokens 照实识别。已与官方 Python `tokenizers.encode(..., add_special_tokens=False)` 逐 token id 比对一致。

## 本仓库自身

- 许可：MIT，见 `LICENSE`。
