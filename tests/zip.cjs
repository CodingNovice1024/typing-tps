/**
 * 纯 Node zip writer 自测：不调用系统 zip，生成的包能被标准 zip 解析流程还原，
 * 且内容 / CRC / 目录项一致。Windows 原生 PowerShell / CMD 同样适用。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createZip, crc32 } = require('../scripts/zip.cjs');

const root = path.resolve(__dirname, '..');
const tmp = path.join(root, 'tests', '.zip-tmp');
const out = path.join(root, 'tests', '.zip-tmp.zip');
fs.rmSync(tmp, { recursive: true, force: true });
fs.rmSync(out, { force: true });
fs.mkdirSync(path.join(tmp, 'extension', 'media'), { recursive: true });
const a = Buffer.from('{"hello":"world"}\n'.repeat(20), 'utf8');
const b = Buffer.from('Apache License\nVersion 2.0\n');
fs.writeFileSync(path.join(tmp, '[Content_Types].xml'), '<Types/>');
fs.writeFileSync(path.join(tmp, 'extension', 'package.json'), a);
fs.writeFileSync(path.join(tmp, 'extension', 'media', 'tokenizer.json'), b);

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

createZip(tmp, out);
const buf = fs.readFileSync(out);

// 定位 EOCD
let eocd = -1;
for (let i = buf.length - 22; i >= 0; i--) {
  if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
}
ok('存在 EOCD', eocd >= 0);
const count = buf.readUInt16LE(eocd + 10);
const cdSize = buf.readUInt32LE(eocd + 12);
const cdOffset = buf.readUInt32LE(eocd + 16);
ok('条目数正确（3 文件 + 2 目录项）', count === 5, String(count));
ok('central directory 落在 EOCD 之前', cdOffset + cdSize === eocd);

const names = [];
const contents = {};
let p = cdOffset;
let crcOk = true;
for (let i = 0; i < count; i++) {
  if (buf.readUInt32LE(p) !== 0x02014b50) { crcOk = false; break; }
  const method = buf.readUInt16LE(p + 10);
  const crc = buf.readUInt32LE(p + 16);
  const compSize = buf.readUInt32LE(p + 20);
  const size = buf.readUInt32LE(p + 24);
  const nameLen = buf.readUInt16LE(p + 28);
  const extraLen = buf.readUInt16LE(p + 30);
  const commentLen = buf.readUInt16LE(p + 32);
  const localOffset = buf.readUInt32LE(p + 42);
  const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
  names.push(name);
  ok(`central header 签名 ${name}`, true);
  if (buf.readUInt32LE(localOffset) !== 0x04034b50) crcOk = false;
  const lNameLen = buf.readUInt16LE(localOffset + 26);
  const lExtraLen = buf.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + lNameLen + lExtraLen;
  const comp = buf.subarray(dataStart, dataStart + compSize);
  const raw = method === 8 ? zlib.inflateRawSync(comp) : comp;
  if (raw.length !== size || crc32(raw) !== crc) crcOk = false;
  if (!name.endsWith('/')) contents[name] = raw;
  p += 46 + nameLen + extraLen + commentLen;
}
ok('local header / CRC / deflate 还原全部一致', crcOk);
ok('目录项带尾斜杠', names.includes('extension/') && names.includes('extension/media/'));
ok('文件内容无损', contents['extension/package.json'].equals(a) && contents['extension/media/tokenizer.json'].equals(b));
ok('UTF-8 文件名标志', buf.readUInt16LE(6) === 0x0800);

// 可复现：同一输入两次产出逐字节一致
const out2 = path.join(root, 'tests', '.zip-tmp2.zip');
createZip(tmp, out2);
ok('打包可复现（固定时间戳 + 排序）', fs.readFileSync(out2).equals(fs.readFileSync(out)));

fs.rmSync(out, { force: true });
fs.rmSync(out2, { force: true });
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`\n=== ZIP 自测：${pass} 通过 / ${fail} 失败 ===`);
if (fail > 0) process.exit(1);
