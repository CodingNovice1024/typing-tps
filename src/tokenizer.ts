import { Tokenizer } from '@huggingface/tokenizers';

export interface EncodeResult {
  /** -1 表示本次编码失败，调用方必须保持上一次 token 数不变 */
  count: number;
  error: string | null;
}

export interface TokenizerService {
  readonly ready: boolean;
  readonly error: string | null;
  encode(text: string): EncodeResult;
}

/**
 * 纯 JS 分词：add_special_tokens=false、无 BOS/EOS、不截断 model_max_length。
 * 与官方 Python tokenizers.encode(s, add_special_tokens=False) 逐 id 一致（见 THIRD-PARTY-NOTICES.md）。
 * 传入 JSON 文本而非路径，便于 Remote / WSL / 容器场景由 workspace.fs 读取，也便于单测。
 */
export function createTokenizer(tokenizerJsonText: string, configJsonText: string): TokenizerService {
  try {
    const tj = JSON.parse(tokenizerJsonText) as object;
    const tc = JSON.parse(configJsonText) as object;
    const tokenizer = new Tokenizer(tj, tc);
    return {
      ready: true,
      error: null,
      encode(text: string): EncodeResult {
        try {
          const ids = tokenizer.encode(text, { add_special_tokens: false }).ids;
          return { count: ids.length, error: null };
        } catch (err) {
          return { count: -1, error: describe(err) };
        }
      },
    };
  } catch (err) {
    const message = describe(err);
    return {
      ready: false,
      error: message,
      encode: () => ({ count: -1, error: message }),
    };
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
