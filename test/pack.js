// Builds extension files in memory for tests.
import { deflateRawSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';

export function zip(files, { store = false, tweak = {} } = {}) {
  const parts = [], index = [];
  let at = 0;
  const list = Array.isArray(files) ? files : Object.entries(files);
  for (const [name, value] of list) {
    const raw = Buffer.from(typeof value === 'object' && !(value instanceof Uint8Array) ? JSON.stringify(value, null, 2) : value);
    const data = store ? raw : deflateRawSync(raw);
    const change = tweak[name] ?? {};
    const nameBytes = Buffer.from(name), localName = Buffer.from(change.localName ?? name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x800, 6); head.writeUInt16LE(store ? 0 : 8, 8);
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(change.size ?? raw.length, 22); head.writeUInt16LE(localName.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x800 | (change.flags ?? 0), 8); entry.writeUInt16LE(change.method ?? (store ? 0 : 8), 10);
    entry.writeUInt32LE(crc32(raw), 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(change.size ?? raw.length, 24); entry.writeUInt16LE(nameBytes.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, localName, data); index.push(entry, nameBytes);
    at += 30 + localName.length + data.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length, 8); end.writeUInt16LE(list.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}

const varint = (n) => { const out = []; while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); return Buffer.from(out); };
const field = (n, data) => Buffer.concat([varint(n * 8 + 2), varint(data.length), data]);
/** A version 3 .crx with a made-up key. The signature is not real. */
export function crx(files, keyText = 'test key') {
  const key = Buffer.from(keyText), id = createHash('sha256').update(key).digest().subarray(0, 16);
  const header = Buffer.concat([field(2, Buffer.concat([field(1, key), field(2, Buffer.from('not a real signature'))])), field(10000, field(1, id))]);
  const start = Buffer.alloc(12);
  start.write('Cr24'); start.writeUInt32LE(3, 4); start.writeUInt32LE(header.length, 8);
  return new Uint8Array(Buffer.concat([start, header, zip(files)]));
}

export function png(tail = '') {
  const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(name, 4); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const size = Buffer.alloc(13); size.writeUInt32BE(1, 0); size.writeUInt32BE(1, 4); size[8] = 8;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', size), chunk('IDAT', Buffer.from([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk('IEND', Buffer.alloc(0)), Buffer.from(tail)]));
}
