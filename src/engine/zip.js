// A small ZIP reader for files we do not trust. It never writes to disk, never
// follows a name, and stops unpacking the moment a limit is passed.
import { LIMITS, PackageError } from './limits.js';

const EOCD = 0x06054b50, CENTRAL = 0x02014b50, LOCAL = 0x04034b50;
const utf8 = new TextDecoder('utf-8');
const latin = new TextDecoder('latin1');

/** Unpack raw deflate data, giving up as soon as it passes `cap` bytes. */
let inflate = async (data, cap) => {
  // Written by hand instead of through a Blob: Safari cannot read a Blob inside a worker
  // when the page was opened as a file.
  const unpacker = new DecompressionStream('deflate-raw');
  const writer = unpacker.writable.getWriter();
  writer.write(data).catch(() => {}); // a problem also shows up on the reading side
  writer.close().catch(() => {});
  const reader = unpacker.readable.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) { reader.cancel().catch(() => {}); throw new PackageError('unpacks to more than it says'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};
export const useInflate = (fn) => { inflate = fn; };

/** Why a file name is not acceptable, or null if it is fine. */
export function badName(name) {
  if (!name || name.length > LIMITS.nameBytes) return 'empty or far too long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(name)) return 'has hidden control characters';
  if (name.includes('\\')) return 'uses backslashes';
  if (name.startsWith('/') || /^[a-z]:/i.test(name)) return 'points outside the extension';
  if (name.split('/').includes('..')) return 'points outside the extension';
  return null;
}

export function readZip(bytes, start = 0) {
  if (bytes.length > LIMITS.packageBytes) throw new PackageError('The file is too big to check safely.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (p) => view.getUint16(p, true);
  const u32 = (p) => view.getUint32(p, true);

  let end = -1;
  for (let p = bytes.length - 22, stop = Math.max(start, p - 65535); p >= stop; p--) {
    if (u32(p) === EOCD && p + 22 + u16(p + 20) <= bytes.length) { end = p; break; }
  }
  if (end < 0) throw new PackageError('This is not a complete extension file (no zip index found).');
  const count = u16(end + 10), dirSize = u32(end + 12), dirAt = u32(end + 16);
  if (count === 0xffff || dirAt === 0xffffffff) throw new PackageError('The file uses a very large zip format that extensions do not need.');
  if (count > LIMITS.files) throw new PackageError(`The file lists ${count} items, more than is safe to check.`);
  // Offsets count from the first zip byte, which a .crx header pushes along.
  const base = end - dirSize - dirAt;
  if (base < 0 || dirAt + base < start) throw new PackageError('The zip index is damaged.');

  const files = new Map();
  const oddities = [];
  let p = dirAt + base, declared = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || u32(p) !== CENTRAL) throw new PackageError('The zip index is damaged.');
    const flags = u16(p + 8), method = u16(p + 10), packed = u32(p + 20), size = u32(p + 24);
    const nameLength = u16(p + 28), extra = u16(p + 30), note = u16(p + 32), at = u32(p + 42) + base;
    if (p + 46 + nameLength > end) throw new PackageError('The zip index is damaged.');
    const rawName = bytes.subarray(p + 46, p + 46 + nameLength);
    const name = (flags & 0x800 ? utf8 : isUtf8(rawName) ? utf8 : latin).decode(rawName);
    p += 46 + nameLength + extra + note;
    if (name.endsWith('/') && size === 0) continue;

    const bad = badName(name);
    if (bad) { oddities.push({ kind: 'name', path: printable(name), why: bad }); continue; }
    if (files.has(name)) { oddities.push({ kind: 'duplicate', path: name, why: 'is listed twice with possibly different contents' }); continue; }
    if (size > LIMITS.fileBytes) { oddities.push({ kind: 'huge', path: name, why: 'is too big to check' }); continue; }
    declared += size;
    if (declared > LIMITS.totalBytes) throw new PackageError('The file unpacks to more than is safe to check.');
    files.set(name, { path: name, size, read: () => readEntry(name, at, method, flags, packed, size, rawName) });
  }

  async function readEntry(name, at, method, flags, packed, size, rawName) {
    if (flags & 1) throw new PackageError('is locked with a password');
    if (at + 30 > bytes.length || u32(at) !== LOCAL) throw new PackageError('is damaged');
    const localName = bytes.subarray(at + 30, at + 30 + u16(at + 26));
    if (localName.length !== rawName.length || localName.some((b, i) => b !== rawName[i])) {
      throw new PackageError('has two different names inside the package');
    }
    const from = at + 30 + u16(at + 26) + u16(at + 28);
    if (from + packed > bytes.length) throw new PackageError('is cut short');
    const data = bytes.subarray(from, from + packed);
    if (method === 0) {
      if (packed !== size) throw new PackageError('is damaged');
      return data;
    }
    if (method !== 8) throw new PackageError('is packed in a way browsers do not use');
    let out;
    try { out = await inflate(data, size); } catch (error) {
      throw error instanceof PackageError ? error : new PackageError('is damaged');
    }
    if (out.length !== size) throw new PackageError('does not match its stated size');
    return out;
  }
  return { files, oddities };
}

const isUtf8 = (raw) => { try { new TextDecoder('utf-8', { fatal: true }).decode(raw); return true; } catch { return false; } };
// eslint-disable-next-line no-control-regex
export const printable = (text) => String(text).slice(0, 200).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '\ufffd');
