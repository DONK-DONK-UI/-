'use strict';
const { deflateRawSync } = require('node:zlib');
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(name, content, options = {}) {
  const filename = Buffer.from(name), data = Buffer.from(content);
  const method = options.stored ? 0 : 8, compressed = method ? deflateRawSync(data) : data;
  const size = options.declaredSize ?? data.length, crc = options.badCrc ? 0 : crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(filename.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(size, 24); central.writeUInt16LE(filename.length, 28);
  if (options.badOffset) central.writeUInt32LE(0xfffffff0, 42);
  const end = Buffer.alloc(22), start = local.length + filename.length + compressed.length;
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(options.count || 1, 8); end.writeUInt16LE(options.count || 1, 10);
  end.writeUInt32LE(central.length + filename.length, 12); end.writeUInt32LE(start, 16);
  return Buffer.concat([local, filename, compressed, central, filename, end]);
}
module.exports = { zip };
