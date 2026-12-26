/**
 * 界面语言解析：language 设置 → 实际 locale。
 * 只由扩展宿主侧引用（使用了 Intl / process.env），Webview 通过 ConfigView.locale 拿到结果。
 * 语言取值与 locale 取值都在 protocol.ts，本文件不出现控制流字面量。
 */
import { LANGUAGE, LOCALE } from './protocol';
import type { LanguageSetting, Locale } from './types';

/** 语言标签是否为中文：zh / zh-CN / zh-Hant-TW 等都算；大小写与下划线归一 */
export function isChineseLocale(tag: string | undefined | null): boolean {
  if (!tag) return false;
  const t = tag.trim().toLowerCase().replace(/_/g, '-');
  return t === 'zh' || t.startsWith('zh-');
}

/**
 * 运行时 / 系统 locale：Intl 默认 locale 优先，POSIX 环境变量兜底。
 * 取不到有效值返回 null（调用方据此回退到英文）。
 */
export function systemLocale(): string | null {
  try {
    const icu = Intl.DateTimeFormat().resolvedOptions().locale;
    if (icu) return icu;
  } catch {
    // 环境没有 ICU 数据时继续看环境变量
  }
  for (const key of ['LC_ALL', 'LC_MESSAGES', 'LANG']) {
    const raw = process.env[key];
    if (!raw) continue;
    // 去掉 .UTF-8 / @modifier 等后缀，只保留语言-地区部分
    const tag = raw.split('.')[0].split('@')[0].replace(/_/g, '-');
    const lower = tag.toLowerCase();
    if (tag && lower !== 'c' && lower !== 'posix') return tag;
  }
  return null;
}

/**
 * auto：优先 VS Code 显示语言（默认跟随系统语言），取不到时回退运行时 locale。
 * 中文 → zh-cn；其他语言、或两者都不明确 → en。显式 en / zh-cn 覆盖自动判定。
 * sys 参数供测试注入，生产不传。
 */
export function resolveLocale(
  setting: LanguageSetting,
  vscodeLanguage?: string,
  sys: string | null | undefined = undefined,
): Locale {
  if (setting === LANGUAGE.ZH_CN) return LOCALE.ZH_CN;
  if (setting === LANGUAGE.EN) return LOCALE.EN;
  const tag = vscodeLanguage || (sys === undefined ? systemLocale() : sys);
  return isChineseLocale(tag) ? LOCALE.ZH_CN : LOCALE.EN;
}
