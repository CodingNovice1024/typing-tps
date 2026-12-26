import * as vscode from 'vscode';
import type { ConfigKey, ConfigValue, ConfigView, UnitStyle } from './types';
import { CFG_KEY, CONFIG_KEYS, CONFIG_SECTION, LANGUAGE, STOP_ON, UNIT_STYLE, DEFAULT_EXPORT_FIELDS, EXPORT_FIELD_OPTIONS } from './protocol';
import { resolveLocale } from './locale';
import type { LanguageSetting } from './types';

export interface Config extends ConfigView {
  stopOn: typeof STOP_ON[keyof typeof STOP_ON];
  unitStyle: UnitStyle;
  language: LanguageSetting;
}

/** 读取 6 个设置项；越界钳到边界、非法枚举回默认。改动一律只对之后生效、不回溯。 */
export function readConfig(): Config {
  const c = vscode.workspace.getConfiguration(CONFIG_SECTION);

  let threshold = c.get<number>(CFG_KEY.ACTIVE_THRESHOLD, 3.0);
  if (!Number.isFinite(threshold)) threshold = 3.0;
  threshold = Math.min(60, Math.max(0, threshold));

  const stopOnRaw = c.get<string>(CFG_KEY.STOP_ON, STOP_ON.ON_SAVE);
  const stopOn: typeof STOP_ON[keyof typeof STOP_ON] =
    stopOnRaw === STOP_ON.MANUAL ? STOP_ON.MANUAL : STOP_ON.ON_SAVE;

  const excludeSaveWindow = c.get<boolean>(CFG_KEY.EXCLUDE_SAVE_WINDOW, true) !== false;

  let exportFields = c.get<string[]>(CFG_KEY.EXPORT_FIELDS, DEFAULT_EXPORT_FIELDS.slice());
  if (!Array.isArray(exportFields)) exportFields = DEFAULT_EXPORT_FIELDS.slice();
  exportFields = exportFields.filter((f) => typeof f === 'string');

  const unitRaw = c.get<string>(CFG_KEY.UNIT_STYLE, UNIT_STYLE.TOKEN);
  const unitStyle: UnitStyle = unitRaw === UNIT_STYLE.TOK ? UNIT_STYLE.TOK : UNIT_STYLE.TOKEN;

  const langRaw = c.get<string>(CFG_KEY.LANGUAGE, LANGUAGE.AUTO);
  const language: LanguageSetting =
    langRaw === LANGUAGE.EN ? LANGUAGE.EN : langRaw === LANGUAGE.ZH_CN ? LANGUAGE.ZH_CN : LANGUAGE.AUTO;

  return {
    activeThreshold: threshold,
    stopOn,
    excludeSaveWindow,
    exportFields,
    unitStyle,
    language,
    locale: resolveLocale(language, vscode.env.language),
  };
}

/** 转成可发给 Webview 的纯数据 */
export function configView(c: Config): ConfigView {
  return {
    activeThreshold: c.activeThreshold,
    stopOn: c.stopOn,
    excludeSaveWindow: c.excludeSaveWindow,
    exportFields: c.exportFields.slice(),
    unitStyle: c.unitStyle,
    language: c.language,
    locale: c.locale,
  };
}

/**
 * 设置界面写入：键白名单 + 值校验 + 越界钳制，写用户级配置。
 * 返回 false 表示被拒绝（调用方可提示），绝不写入任意键或任意类型的值。
 */
export async function writeConfigValue(key: ConfigKey, value: ConfigValue): Promise<boolean> {
  if (!CONFIG_KEYS.includes(key)) return false;
  const c = vscode.workspace.getConfiguration(CONFIG_SECTION);
  let v: ConfigValue = value;

  switch (key) {
    case CFG_KEY.ACTIVE_THRESHOLD: {
      if (typeof value !== 'number' || !Number.isFinite(value)) return false;
      v = Math.min(60, Math.max(0, Math.round(value * 10) / 10));
      break;
    }
    case CFG_KEY.STOP_ON:
      if (value !== STOP_ON.ON_SAVE && value !== STOP_ON.MANUAL) return false;
      break;
    case CFG_KEY.EXCLUDE_SAVE_WINDOW:
      if (typeof value !== 'boolean') return false;
      break;
    case CFG_KEY.UNIT_STYLE:
      if (value !== UNIT_STYLE.TOKEN && value !== UNIT_STYLE.TOK) return false;
      break;
    case CFG_KEY.LANGUAGE:
      if (value !== LANGUAGE.AUTO && value !== LANGUAGE.EN && value !== LANGUAGE.ZH_CN) return false;
      break;
    case CFG_KEY.EXPORT_FIELDS: {
      if (!Array.isArray(value)) return false;
      v = value.filter((f) => typeof f === 'string' && EXPORT_FIELD_OPTIONS.includes(f));
      break;
    }
  }

  try {
    await c.update(key, v, vscode.ConfigurationTarget.Global);
    return true;
  } catch {
    return false;
  }
}
