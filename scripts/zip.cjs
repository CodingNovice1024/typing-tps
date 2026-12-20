/**
 * 纯 Node 内置模块（fs / zlib）生成标准 ZIP 文件，不调用系统 `zip` 命令。
 * Windows 原生 PowerShell / CMD 没有 zip，故打包必须脱离外部可执行文件。
 *
 * 支持：UTF-8 文件名（flag 0x0800）、deflate（method 8）、目录项（尾 '/'）、
 * local file header + central directory + EOCD 三段结构。产物为 VSIX 所用的标准 zip。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// 固定时间戳：保证同一份输入产出逐字节一致的 .vsix（可复现打包）
const DOS_TIME = 0; // 00:00:00
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01（DOS epoch）

/** 递归收集目录项与文件项；name 为 zip 内的相对路径（'/' 分隔） */
function collect(root) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const name = prefix + ent.name;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        out.push({ name: name + '/', full, isDir: true });
        walk(full, name + '/');
      } else if (ent.isFile()) {
        out.push({ name, full, isDir: false });
      }
    }
  };
  walk(root, '');
  return out;
}

function createZip(rootDir, outFile) {
  const entries = collect(rootDir);
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const ent of entries) {
    const nameBuf = Buffer.from(ent.name, 'utf8');
    const data = ent.isDir ? Buffer.alloc(0) : fs.readFileSync(ent.full);
    const comp = ent.isDir ? data : zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const method = ent.isDir ? 0 : 8;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // local file header signature
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // general purpose bit flag: UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra field length
    chunks.push(local, nameBuf, comp);
    central.push({ nameBuf, method, crc, compSize: comp.length, size: data.length, offset, isDir: ent.isDir });
    offset += local.length + nameBuf.length + comp.length;
  }

  const cdOffset = offset;
  for (const c of central) {
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); // central directory header signature
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(c.method, 10);
    cd.writeUInt16LE(DOS_TIME, 12);
    cd.writeUInt16LE(DOS_DATE, 14);
    cd.writeUInt32LE(c.crc, 16);
    cd.writeUInt32LE(c.compSize, 20);
    cd.writeUInt32LE(c.size, 24);
    cd.writeUInt16LE(c.nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra field length
    cd.writeUInt16LE(0, 32); // file comment length
    cd.writeUInt16LE(0, 34); // disk number start
    cd.writeUInt16LE(0, 36); // internal file attributes
    cd.writeUInt32LE(c.isDir ? 0x10 : 0, 38); // external file attributes
    cd.writeUInt32LE(c.offset, 42); // relative offset of local header
    chunks.push(cd, c.nameBuf);
    offset += cd.length + c.nameBuf.length;
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // end of central directory signature
  eocd.writeUInt16LE(0, 4); // number of this disk
  eocd.writeUInt16LE(0, 6); // disk with central directory
  eocd.writeUInt16LE(central.length, 8);
  eocd.writeUInt16LE(central.length, 10);
  eocd.writeUInt32LE(offset - cdOffset, 12); // size of central directory
  eocd.writeUInt32LE(cdOffset, 16); // offset of central directory
  eocd.writeUInt16LE(0, 20); // comment length
  chunks.push(eocd);

  fs.writeFileSync(outFile, Buffer.concat(chunks));
}

module.exports = { createZip, crc32 };
