import * as fs from 'fs';
import * as path from 'path';
import { Tokenizer } from '@huggingface/tokenizers';
import { createTokenizer } from '../src/tokenizer';
import { ContributionBuffer, Session } from '../src/session';
import { Timeline } from '../src/timeline';
import { peakAndMin, averageSpeed, applyIdleTimeout } from '../src/stats';
import {
  statusBarText, statusBarTooltip, cardLabels, legendLabels,
  setLocale, getLocale, languageOptions, commandButtons, exportFieldLabels, formattingStateLabel,
  hoverText, cardValues, thresholdHistoryLine, formatThreshold,
} from '../src/i18n';
import { formatSpeed, formatCpm, formatCount, formatDuration } from '../src/units';
import { TERM_TOKEN, speedUnit, countUnit } from '../src/i18n';
import { LOCALE, LANGUAGE, FIELD } from '../src/protocol';
import { resolveLocale, isChineseLocale } from '../src/locale';
import type { LiveSnapshot } from '../src/types';

const root = process.cwd();
// 既有断言按简体中文文案写；M 节新增英文 / locale 解析断言，切到英文后再切回
setLocale(LOCALE.ZH_CN);
let pass = 0;
let fail = 0;

function ok(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function eq(name: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  ok(name, a === b, `got ${a}, expected ${b}`);
}
function near(name: string, actual: number, expected: number, eps = 1e-6): void {
  ok(name, Math.abs(actual - expected) < eps, `got ${actual}, expected ${expected}`);
}
function section(name: string): void {
  console.log(`\n[${name}]`);
}

/* ---------------- A. 分词一致性基准（8 组） ---------------- */
section('A · 分词一致性基准');
const tj = fs.readFileSync(path.join(root, 'media', 'tokenizer.json'), 'utf8');
const tc = fs.readFileSync(path.join(root, 'media', 'tokenizer_config.json'), 'utf8');
const raw = new Tokenizer(JSON.parse(tj), JSON.parse(tc));
const svc = createTokenizer(tj, tc);
ok('A0 分词器就绪', svc.ready, svc.error ?? '');

const long = 'const x = 1;\nfunction add(a, b) { return a + b; }\n'.repeat(400);
const cases: Array<[string, string, number, number[]]> = [
  ['G1 Hello!', 'Hello!', 2, [19923, 3]],
  ['G2 Hello world', 'Hello world', 2, [19923, 2058]],
  ['G3 const x = 1;', 'const x = 1;', 6, [3949, 1527, 438, 223, 19, 29]],
  ['G4 你好，世界！', '你好，世界！', 4, [30594, 303, 3427, 1175]],
  ['G5 function add', 'function add(a,b){return a+b;}', 9, [8701, 1258, 6036, 16181, 29000, 3916, 260, 25846, 83256]],
  ['G6 added token', '<｜begin▁of▁sentence｜>', 1, [0]],
  ['G7a end of sentence', 'Hello <｜end▁of▁sentence｜> world', 4, [19923, 223, 1, 2058]],
  ['G7b emoji + combining', '😁🚀 é', 6, [28927, 226, 74287, 225, 312, 17793]],
  ['G7c whitespace', '    \t\n  ', 3, [290, 7028, 262]],
  ['G7d mixed CJK', '中文混合const x=1;', 7, [21134, 14769, 3949, 1527, 31, 19]],
  ['G8 20000 字符长代码', long, 7600, [3949, 1527, 438, 223, 19, 510]],
];
for (const [name, text, count, head] of cases) {
  const ids = raw.encode(text, { add_special_tokens: false }).ids;
  eq(`${name} · ids`, ids.slice(0, head.length), head);
  eq(`${name} · count`, ids.length, count);
  eq(`${name} · service count`, svc.encode(text).count, count);
}

/* ---------------- B. 净增量缓冲区 ---------------- */
section('B · 净增量法与回落');
const b = new ContributionBuffer();
b.applyChange(0, 0, 'Hello');
eq('B1 插入', b.text(), 'Hello');
eq('B1 码点', b.charCount(), 5);
b.applyChange(5, 0, ' world');
eq('B2 追加', b.text(), 'Hello world');
b.applyChange(5, 6, '');
eq('B3 删除尾部回落', b.text(), 'Hello');
b.applyChange(0, 2, 'Ha');
eq('B4 替换头部', b.text(), 'Hallo');
b.applyChange(0, 5, '');
eq('B5 全删回落', b.text(), '');
eq('B5 空文本 0 字符', b.charCount(), 0);
eq('B5 空文本 0 token', svc.encode(b.text()).count, 0);

const uni = new ContributionBuffer();
uni.applyChange(0, 0, '😁中');
eq('B6 Unicode 码点（emoji 算 1）', uni.charCount(), 2);

const mid = new ContributionBuffer();
mid.applyChange(0, 0, 'abcdef');
mid.applyChange(2, 2, 'XY');
eq('B7 跨片段替换按文档顺序拼接', mid.text(), 'abXYef');

/* ---------------- C. 有效时间轴与阈值 ---------------- */
section('C · 有效时间轴 / 0s / 60s');
const tl = new Timeline();
tl.advance(1000, 3, true);
eq('C1 首次事件前不计', tl.totalEffectiveSec, 0);
tl.advance(3000, 3, false);
eq('C2 间隔内整段累加', tl.totalEffectiveSec, 2);
tl.advance(9000, 3, false);
eq('C3 超阈值整段不计', tl.totalEffectiveSec, 2);
tl.pushPoint(9000, 10, 20);
eq('C4 曲线点落在有效时间轴', tl.getSamples()[0].tActive, 2);

const t0 = new Timeline();
t0.advance(0, 0, true);
t0.advance(5000, 0, false);
eq('C5 0s 关闭剔除，停顿计入', t0.totalEffectiveSec, 5);

const t60 = new Timeline();
t60.advance(0, 60, true);
t60.advance(59000, 60, false);
eq('C6 阈值 60 边界', t60.totalEffectiveSec, 59);

const tg = new Timeline();
tg.advance(0, 3, true);
tg.advance(10000, 3, false);
eq('C7 超阈值不推进横轴', tg.totalEffectiveSec, 0);

/* ---------------- D. 首尾快照钳零与负斜率 ---------------- */
section('D · ① 首尾快照 / 钳零 / 负斜率');
const d1 = new Timeline();
d1.advance(0, 3, true);
d1.advance(1000, 3, false);
d1.pushPoint(1000, 10, 20);
d1.advance(2000, 3, false);
d1.pushPoint(2000, 0, 0);
ok('D1 删字瞬时斜率为负', d1.getSamples()[1].slope < 0, String(d1.getSamples()[1].slope));
eq('D2 速度钳零', d1.getSamples()[1].rolling60, 0);
eq('D3 CPM 钳零', d1.getSamples()[1].rolling60cpm, 0);

const d2 = new Timeline();
d2.advance(0, 3, true);
d2.advance(1000, 3, false); d2.pushPoint(1000, 10, 20);
d2.advance(2000, 3, false); d2.pushPoint(2000, 15, 30);
d2.advance(3000, 3, false); d2.pushPoint(3000, 12, 24);
eq('D4 首尾快照 C(t)-C(t-60)', d2.getSamples()[2].rolling60, 4);
ok('D5 窗口速度非负', d2.getSamples()[2].rolling60 >= 0);

const d3 = new Timeline();
d3.advance(0, 120, true);
for (let i = 1; i <= 70; i++) {
  d3.advance(i * 1000, 120, false);
  d3.pushPoint(i * 1000, i, i * 2);
}
near('D6 满 60 秒窗口分母为 60', d3.getSamples()[69].rolling60, 1);
eq('D7 会话不足 60 秒用已有分母', d3.getSamples()[0].rolling60, 1);

/* ---------------- E. 统计口径 ---------------- */
section('E · 最高 / 最低 / 平均 / 停顿归零');
const { peak, min } = peakAndMin(d3.getSamples());
near('E1 最高', peak ?? -1, 1);
near('E2 最低（严格 > 0）', min ?? -1, 1);
eq('E3 空序列', peakAndMin([]), { peak: null, min: null });
const zeroOnly = [{ tActive: 1, tWall: 1, tokens: 0, chars: 0, slope: 0, rolling60: 0, rolling60cpm: 0 }];
eq('E4 全 0 时最低为 null（显示 —）', peakAndMin(zeroOnly), { peak: 0, min: null });
eq('E5 平均速度', averageSpeed(120, 60), 2);
eq('E6 总用时为 0', averageSpeed(100, 0), 0);
eq('E7 停顿超阈值归零', applyIdleTimeout(5, 100, 4000, 3), { speed: 0, cpm: 0 });
eq('E8 停顿未超阈值保持', applyIdleTimeout(5, 100, 2000, 3), { speed: 5, cpm: 100 });
eq('E9 0s 不归零', applyIdleTimeout(5, 100, 4000, 0), { speed: 5, cpm: 100 });

/* ---------------- F. 单位切换（单位位 / 术语位） ---------------- */
section('F · 单位样式');
eq('F1 speedUnit token', speedUnit('token'), 'token/s');
eq('F2 speedUnit tok', speedUnit('tok'), 'tok/s');
eq('F3 countUnit tok', countUnit('tok'), 'tok');
eq('F4 术语位常量', TERM_TOKEN, 'token');
eq('F5 统计卡术语位不变', cardLabels('tok').totalTokens, '总 token 数');
eq('F6 统计卡速率单位切换', cardLabels('tok').avg, '平均 tok/s');
eq('F7 图例术语位不变', legendLabels('tok').cumulative, '累计 token');
eq('F8 纵轴单位切换', legendLabels('tok').yAxis, 'tok');

const snap: LiveSnapshot = {
  state: 'running', tokens: 1284, chars: 2568,
  speed: 12.34, cpm: 320, avgSpeed: 6.67,
  totalEffectiveSec: 192.4, activeThreshold: 3.0, unitStyle: 'token',
  points: [], thresholdHistory: [], freezeSegments: [],
  peak: 20.1, min: 1.2, startedAtWall: Date.now(), finishedAtWall: null,
  tokenizerReady: true, error: null, slowMode: false,
};
eq('F9 状态栏文案', statusBarText(snap), '⌨ 12.34 token/s · 320 CPM · 1,284 token');
eq('F10 tok 状态栏', statusBarText({ ...snap, unitStyle: 'tok' }), '⌨ 12.34 tok/s · 320 CPM · 1,284 tok');
ok('F11 停止前缀', statusBarText({ ...snap, state: 'stopped' }).startsWith('⏸ '));
ok('F12 定格前缀', statusBarText({ ...snap, state: 'frozen' }).startsWith('❄ '));
ok('F12b 运行中显示键盘前缀', statusBarText(snap).startsWith('⌨ '));
ok('F12c 三前缀互斥',
  statusBarText({ ...snap, state: 'stopped' }).indexOf('⌨') === -1 &&
  statusBarText({ ...snap, state: 'stopped' }).indexOf('❄') === -1 &&
  statusBarText({ ...snap, state: 'frozen' }).indexOf('⏸') === -1 &&
  statusBarText({ ...snap, state: 'frozen' }).indexOf('⌨') === -1 &&
  statusBarText(snap).indexOf('⏸') === -1 && statusBarText(snap).indexOf('❄') === -1);
ok('F13 tooltip 标注 60 秒平均', statusBarTooltip(snap).includes('最近 60 秒平均'));
ok('F14 tooltip 含总用时', statusBarTooltip(snap).includes('03:12.4'));
ok('F15 0s 显示关闭', statusBarTooltip({ ...snap, activeThreshold: 0 }).includes('活跃阈值 关闭'));

/* ---------------- G. 数值格式 ---------------- */
section('G · 数值格式');
eq('G1 速率 2 位小数', formatSpeed(12.345), '12.35');
eq('G2 速率钳零', formatSpeed(-5), '0.00');
eq('G3 CPM 取整', formatCpm(319.6), '320');
eq('G4 计数千分位', formatCount(1284), '1,284');
eq('G5 计数钳零', formatCount(-3), '0');
eq('G6 总用时 mm:ss.s', formatDuration(192.4), '03:12.4');
eq('G7 总用时补零', formatDuration(0), '00:00.0');

/* ---------------- H. 曲线抽稀 ---------------- */
section('H · 2000 点抽稀');
const big = new Timeline();
big.advance(0, 120, true);
for (let i = 1; i <= 3000; i++) {
  big.advance(i * 1000, 120, false);
  const v = i < 1500 ? i : 3000 - i;
  big.pushPoint(i * 1000, v, v * 2);
}
const draw = big.getDrawPoints();
ok('H1 点数上限', draw.length <= 2000, String(draw.length));
ok('H2 保留首点', draw[0].tActive === 1);
ok('H3 保留末点', draw[draw.length - 1].tActive === 3000);
ok('H4 保留回落拐点', draw.some((p) => p.tActive === 1500));

/* ---------------- I. 会话状态机 ---------------- */
section('I · 会话状态机 / 阈值史 / 定格段');
const s2 = new Session(3, 1000);
s2.recordChange({ rangeOffset: 0, rangeLength: 0, text: 'abc' }, 1000, 3, true);
s2.commit(2);
eq('I1 token 数', s2.tokens, 2);
eq('I2 字符数', s2.chars, 3);
eq('I3 起始阈值史', s2.thresholdHistory.length, 1);
s2.startFreeze(2000);
eq('I4 进入定格', s2.state, 'frozen');
s2.endFreeze(3000);
eq('I5 解除定格', s2.state, 'running');
eq('I6 定格段入史', s2.freezeSegments.length, 1);
s2.addThresholdChange(0, 4000);
eq('I7 阈值变更入史', s2.thresholdHistory.length, 2);
eq('I8 0s 照实记录', s2.thresholdHistory[1].value, 0);
s2.stop(5000);
eq('I9 停止态', s2.state, 'stopped');
const live = s2.snapshot('tok', 0, 5000);
eq('I10 快照单位', live.unitStyle, 'tok');
eq('I11 快照状态', live.state, 'stopped');

/* ---------------- K. 自查回归：跨文件坐标 / 定格时长 / 空闲边界 ---------------- */
section('K · 自查回归');

{
  // 跨文件共用一个「文档绝对偏移」坐标系会串味：A 文件的偏移不得裁剪 B 文件的片段
  const sx = new Session(3, 0);
  sx.recordChange({ rangeOffset: 0, rangeLength: 0, text: 'Hello' }, 0, 3, true, 'file:///a.ts');
  sx.recordChange({ rangeOffset: 0, rangeLength: 0, text: 'World' }, 10, 3, false, 'file:///b.ts');
  eq('K1 两文档贡献按首次顺序拼接', sx.text, 'HelloWorld');
  eq('K1 两文档独立缓冲区', sx.contributions.size, 2);
  eq('K1 聚合字符数', sx.chars, 10);
  sx.recordChange({ rangeOffset: 0, rangeLength: 5, text: '' }, 20, 3, false, 'file:///b.ts');
  eq('K2 B 文件删除不影响 A 文件', sx.text, 'Hello');
  sx.recordChange({ rangeOffset: 0, rangeLength: 5, text: '' }, 30, 3, false, 'file:///a.ts');
  eq('K3 A 文件删除后空文本', sx.text, '');
  eq('K3 码点同步回落', sx.charCount(), 0);
}

{
  // 再按一次快捷键恢复定格：定格时长不得计入总用时，优先级高于 0s「关闭剔除」
  const sf = new Session(0, 1000);
  sf.recordChange({ rangeOffset: 0, rangeLength: 0, text: 'a' }, 1000, 0, true);
  sf.commit(1);
  sf.recordChange({ rangeOffset: 1, rangeLength: 0, text: 'b' }, 2000, 0, false);
  eq('K4 定格前总用时 1s', sf.totalEffectiveSec, 1);
  sf.startFreeze(2000);
  sf.endFreeze(12000); // 再按一次，定格 10 秒
  eq('K5 定格不推进时间轴', sf.totalEffectiveSec, 1);
  near('K6 定格墙钟时长 10s', sf.freezeSegments[0].durationSec, 10);
  sf.recordChange({ rangeOffset: 2, rangeLength: 0, text: 'c' }, 13000, 0, false);
  eq('K7 0s 下恢复后 Δt 只算 1s，定格 10s 被剔除', sf.totalEffectiveSec, 2);
}

{
  // 空闲边界：无速度时无需定时刷新；有速度时给出精确边界
  const si = new Session(3, 1000);
  eq('K8 无数据无定时刷新', si.nextIdleBoundaryMs(3, 1000), null);
  si.recordChange({ rangeOffset: 0, rangeLength: 0, text: 'a' }, 1000, 3, true);
  si.commit(1);
  si.recordChange({ rangeOffset: 1, rangeLength: 0, text: 'b' }, 2000, 3, false);
  si.commit(2); // 有效时间 1s、rolling60 > 0
  eq('K9 有速度时给出钳零边界', si.nextIdleBoundaryMs(3, 2000), 2000 + 3000 + 20);
  eq('K10 0s 无钳零边界', si.nextIdleBoundaryMs(0, 2000), null);
  eq('K11 已钳零后不再刷新（防 16ms 空转）', si.nextIdleBoundaryMs(3, 6000), null);
  si.startFreeze(2000);
  eq('K12 定格态无定时刷新', si.nextIdleBoundaryMs(3, 2000), null);
}

/* ---------------- L. 自查回归：分词失败降级不留平台、原因不吞 ---------------- */
section('L · 失败降级');
{
  const sd = new Session(3, 1000);
  sd.recordChange({ rangeOffset: 0, rangeLength: 0, text: 'a' }, 1000, 3, true);
  sd.commit(1);
  eq('L1 初始 1 个曲线点', sd.timeline.getSamples().length, 1);
  sd.recordChange({ rangeOffset: 1, rangeLength: 0, text: 'b' }, 2000, 3, false);
  sd.hold();
  eq('L2 hold 不产生曲线点（不留平台）', sd.timeline.getSamples().length, 1);
  eq('L3 hold 保持上一次 token 数', sd.tokens, 1);
  ok('L4 deferred 标记', sd.hasDeferredCommit);
  sd.recordChange({ rangeOffset: 2, rangeLength: 0, text: 'c' }, 3000, 3, false);
  sd.hold();
  eq('L5 连续失败仍不打点', sd.timeline.getSamples().length, 1);
  sd.commit(3); // 恢复后一次性补算
  eq('L6 恢复后只补 1 个点', sd.timeline.getSamples().length, 2);
  ok('L7 deferred 清除', !sd.hasDeferredCommit);
  eq('L8 恢复后 token 数', sd.tokens, 3);
  eq('L9 时间轴在失败期间照常推进', sd.timeline.getSamples()[1].tActive, 2);
  ok('L10 statusBar tooltip 带失败原因',
    statusBarTooltip({ ...snap, tokenizerReady: false, error: 'bad json at line 3' }).includes('bad json at line 3'));
}

/* ---------------- J. 降级 ---------------- */
section('J · 分词失败降级');
const bad = createTokenizer('{ not json', '{}');
eq('J1 加载失败标记', bad.ready, false);
eq('J2 编码返回 -1', bad.encode('x').count, -1);

/* ---------------- M. 界面语言解析与英文 catalog ---------------- */
section('M · 界面语言');
ok('M1 isChineseLocale 简体', isChineseLocale('zh-CN'));
ok('M2 isChineseLocale 繁体 / 纯 zh / 下划线', isChineseLocale('zh-Hant-TW') && isChineseLocale('zh') && isChineseLocale('zh_CN'));
ok('M3 isChineseLocale 英文 / 空', !isChineseLocale('en-US') && !isChineseLocale('fr') && !isChineseLocale(null));
eq('M4 auto + 中文显示语言', resolveLocale(LANGUAGE.AUTO, 'zh-cn', 'en-US'), LOCALE.ZH_CN);
eq('M5 auto + 英文显示语言', resolveLocale(LANGUAGE.AUTO, 'en', 'zh-CN'), LOCALE.EN);
eq('M6 auto + 其他语言', resolveLocale(LANGUAGE.AUTO, 'ja', 'ja-JP'), LOCALE.EN);
eq('M7 auto 显示语言缺席，运行时中文', resolveLocale(LANGUAGE.AUTO, undefined, 'zh_CN.UTF-8'), LOCALE.ZH_CN);
eq('M8 auto 两者都不明确 → 英文', resolveLocale(LANGUAGE.AUTO, undefined, null), LOCALE.EN);
eq('M9 显式英文覆盖中文系统', resolveLocale(LANGUAGE.EN, 'zh-cn', 'zh-CN'), LOCALE.EN);
eq('M10 显式中文覆盖英文系统', resolveLocale(LANGUAGE.ZH_CN, 'en', 'en-US'), LOCALE.ZH_CN);

eq('M11 初始 locale 为中文', getLocale(), LOCALE.ZH_CN);
setLocale(LOCALE.EN);
eq('M12 切到英文', getLocale(), LOCALE.EN);
eq('M13 英文状态栏仍带 ⌨ 前缀', statusBarText(snap), '⌨ 12.34 token/s · 320 CPM · 1,284 token');
eq('M14 英文停止前缀', statusBarText({ ...snap, state: 'stopped' }).startsWith('⏸ '), true);
eq('M15 英文定格前缀', statusBarText({ ...snap, state: 'frozen' }).startsWith('❄ '), true);
ok('M16 英文 tooltip 标题', statusBarTooltip(snap).includes('Last 60 seconds'));
ok('M17 英文 tooltip 不含中文', !/[\u4e00-\u9fff]/.test(statusBarTooltip(snap)));
ok('M18 英文 tooltip 带失败原因',
  statusBarTooltip({ ...snap, tokenizerReady: false, error: 'bad json' }).includes('Tokenizer unavailable: bad json'));
eq('M19 英文阈值 0 显示 Off', formatThreshold(0), 'Off');
ok('M20 英文 tooltip 阈值', statusBarTooltip({ ...snap, activeThreshold: 0 }).includes('Active threshold Off'));
eq('M21 英文统计卡标签', cardLabels('tok').avg, 'Average tok/s');
eq('M22 英文总数标签', cardLabels('token').totalTokens, 'Total Tokens');
eq('M23 英文最低速度标签', cardLabels('token').min, 'Minimum Typing Speed (above 0 token/s)');
eq('M24 英文图例累计', legendLabels('token').cumulative, 'Cumulative Tokens');
eq('M25 英文横轴标签', legendLabels('token').xAxis, 'Active Time / s');
eq('M26 英文纵轴仍随 unitStyle', legendLabels('tok').yAxis, 'tok');
ok('M27 英文 hover 浮层', hoverText('token', 12.3, 42, -0.5).includes('Speed now -0.50 token/s'));
eq('M28 英文峰值卡数值', cardValues(snap).peak, '20.10 token/s');
eq('M29 英文阈值史行', thresholdHistoryLine({ tActive: 1.2, tWall: '10:00:00', value: 0 }), 'T=1.2 s (10:00:00) → Off');
eq('M30 语言选项 3 项', languageOptions().length, 3);
eq('M31 语言选项取值', languageOptions().map((o) => o.value).join(','), 'auto,en,zh-cn');
ok('M32 语言选项标签为英文', languageOptions()[0].label.includes('Auto'));
eq('M33 英文按钮仍 5 个', commandButtons().length, 5);
ok('M34 英文按钮标签', commandButtons()[0].label === 'Start' && commandButtons()[4].label === 'Freeze / Resume');
eq('M35 英文导出字段名', exportFieldLabels()[FIELD.TOTAL_TOKENS], 'Total Tokens');
eq('M36 格式化开关状态英文', formattingStateLabel(false), 'Included');
eq('M37 格式化开关默认英文', formattingStateLabel(undefined), 'Excluded');
ok('M38 英文统计卡与图例不混入中文', !/[\u4e00-\u9fff]/.test(cardLabels('token').peak + legendLabels('token').rolling));

setLocale(LOCALE.ZH_CN);
eq('M39 切回中文', getLocale(), LOCALE.ZH_CN);
eq('M40 中文统计卡标签恢复', cardLabels('tok').avg, '平均 tok/s');
eq('M41 中文按钮标签恢复', commandButtons()[0].label, '开始统计');
eq('M42 中文语言选项标签恢复', languageOptions()[0].label, '自动（跟随系统语言）');

console.log(`\n=== 自测结果：${pass} 通过 / ${fail} 失败 ===`);
if (fail > 0) process.exit(1);
