// Reads the names and texts out of an Info.plist, the label every Mac app carries. Apple
// writes it as XML or in a compact binary form. Both are strangers' data: nothing here
// trusts a length or a position without checking it.
const MAX = 1e6;
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** Every key with a text value, wherever it sits. The outermost one wins. */
export function readTexts(bytes) {
  if (bytes.length > MAX) return new Map();
  const start = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
  try { return start.toString('latin1', 0, 8) === 'bplist00' ? binary(start) : xml(start.toString('utf8')); } catch { return new Map(); }
}

function xml(text) {
  const out = new Map(), plain = (t) => t.replace(/&(lt|gt|amp|quot|apos);/g, (_, n) => ENTITIES[n]).trim();
  for (const [, key, value] of text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<key>([^<]{1,200})<\/key>\s*<string>([^<]{0,2000})<\/string>/g)) if (!out.has(plain(key))) out.set(plain(key), plain(value));
  return out;
}

function binary(b) {
  const out = new Map(), end = b.length - 32;
  const offsetSize = b[end + 6], refSize = b[end + 7];
  const count = Number(b.readBigUInt64BE(end + 8)), top = Number(b.readBigUInt64BE(end + 16)), table = Number(b.readBigUInt64BE(end + 24));
  if (!(offsetSize >= 1 && offsetSize <= 6 && refSize >= 1 && refSize <= 6) || table + count * offsetSize > end) return out;
  const at = (n) => { if (n >= count) throw new RangeError(); return b.readUIntBE(table + n * offsetSize, offsetSize); };
  // The low half of the first byte is the length, or 15 when a longer number follows.
  const length = (p) => { const n = b[p] & 15; if (n < 15) return [n, p + 1]; const size = 1 << (b[p + 1] & 15); if (size > 4) throw new RangeError(); return [b.readUIntBE(p + 2, size), p + 2 + size]; };
  const text = (n) => {
    const p = at(n), type = b[p] >> 4;
    if (type !== 5 && type !== 6) return null;
    const [size, from] = length(p), to = from + size * (type === 6 ? 2 : 1);
    if (size > 2000 || to > table) return null;
    return type === 5 ? b.toString('latin1', from, to) : Buffer.from(b.subarray(from, to)).swap16().toString('utf16le');
  };
  const waiting = [top], seen = new Set();
  while (waiting.length && seen.size < 200) {
    const n = waiting.shift(), p = at(n);
    if (seen.has(n) || b[p] >> 4 !== 13) continue;
    seen.add(n);
    const [size, from] = length(p);
    if (from + size * refSize * 2 > table) continue;
    for (let i = 0; i < size; i++) {
      const key = text(b.readUIntBE(from + i * refSize, refSize)), ref = b.readUIntBE(from + (size + i) * refSize, refSize), value = text(ref);
      if (value === null) waiting.push(ref); else if (key !== null && !out.has(key)) out.set(key, value);
    }
  }
  return out;
}
