/**
 * SSOT 静态检查：
 * 1) 除 src/i18n.ts 外，src/ 下不得出现用户可见的中文字符串字面量（注释允许）；
 * 2) 控制流标识符（protocol.ts 导出的值）不得在非 protocol/i18n 文件中以字面量出现；
 * 3) i18n.ts 的每个导出都必须有引用，杜绝未使用常量 / 重复定义的死文案。
 *
 * locale 切换只需替换 src/i18n.ts 这一个点。
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const files = [];
const walk = (dir) => {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full);
    else if (ent.name.endsWith('.ts')) files.push(full);
  }
};
walk(srcDir);

const rel = (f) => path.relative(root, f).replace(/\\/g, '/');
const i18nFile = path.join(srcDir, 'i18n.ts');
const protocolFile = path.join(srcDir, 'protocol.ts');
const i18n = fs.readFileSync(i18nFile, 'utf8');
const protocol = fs.readFileSync(protocolFile, 'utf8');

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

/** 去掉行注释与块注释，返回可能含字符串字面量的代码行 */
function codeLines(text) {
  const out = [];
  let inBlock = false;
  text.split(/\r?\n/).forEach((line, i) => {
    let s = line;
    if (inBlock) {
      const end = s.indexOf('*/');
      if (end < 0) return;
      s = s.slice(end + 2);
      inBlock = false;
    }
    let guard = 0;
    while (s.includes('/*') && guard++ < 8) {
      const a = s.indexOf('/*');
      const b = s.indexOf('*/', a + 2);
      if (b < 0) { s = s.slice(0, a); inBlock = true; break; }
      s = s.slice(0, a) + s.slice(b + 2);
    }
    // 行注释：本项目的字符串里不含 "//"（分词口径 / URL 均无），直接截断即可
    const c = s.indexOf('//');
    if (c >= 0) s = s.slice(0, c);
    out.push({ n: i + 1, text: s });
  });
  return out;
}

// 1) 中文 UI 字面量只能存在于 i18n.ts
const cn = /[\u4e00-\u9fff]/;
const leaks = [];
for (const f of files) {
  if (f === i18nFile) continue;
  for (const l of codeLines(fs.readFileSync(f, 'utf8'))) {
    if (cn.test(l.text)) leaks.push(`${rel(f)}:${l.n}: ${l.text.trim().slice(0, 100)}`);
  }
}
ok('非 i18n.ts 文件无中文 UI 字面量（注释除外）', leaks.length === 0, leaks.join(' | '));

// 2) 控制流 magic string 只存在于 protocol.ts（i18n.ts 里的同名字符属文案，允许）
const controlValues = new Set();
for (const m of protocol.matchAll(/:\s*'([^']+)'/g)) controlValues.add(m[1]);
ok('protocol 常量集合非空', controlValues.size >= 20, String(controlValues.size));
const magic = [];
for (const f of files) {
  if (f === protocolFile || f === i18nFile) continue;
  for (const l of codeLines(fs.readFileSync(f, 'utf8'))) {
    for (const m of l.text.matchAll(/'([^']*)'/g)) {
      if (controlValues.has(m[1])) magic.push(`${rel(f)}:${l.n}: '${m[1]}'`);
    }
  }
}
ok('控制流标识符无散落字面量', magic.length === 0, magic.join(' | '));

// 3) catalog 导出的每个符号都被引用
const exported = [...i18n.matchAll(/export (?:const|function) ([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]);
const distinct = [...new Set(exported)];
const allCode = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  + fs.readFileSync(path.join(root, 'tests', 'selfcheck.ts'), 'utf8');
const unused = distinct.filter((name) => {
  const uses = allCode.match(new RegExp(`\\b${name}\\b`, 'g'));
  return !uses || uses.length < 2; // 1 次 = 只有定义处
});
ok(`i18n 导出全部被引用（${distinct.length} 项）`, unused.length === 0, unused.join(', '));

console.log(`\n=== Catalog 检查：${pass} 通过 / ${fail} 失败 ===`);
if (fail > 0) process.exit(1);
