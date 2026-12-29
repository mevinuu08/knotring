// Opens .crx, .xpi and .zip bytes, and reads what the signature block says.
import { readZip } from './zip.js';
import { LIMITS, PackageError } from './limits.js';

const text = new TextDecoder();

export async function openPackage(bytes, label = '') {
  if (bytes.length > LIMITS.packageBytes) throw new PackageError('The file is too big to check safely.');
  const signer = {};
  let start = 0, format = 'zip';
  if (text.decode(bytes.subarray(0, 4)) === 'Cr24') {
    format = 'crx';
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 16) throw new PackageError('The .crx file is cut short.');
    const version = view.getUint32(4, true);
    if (version === 3) {
      const size = view.getUint32(8, true);
      start = 12 + size;
      if (start > bytes.length) throw new PackageError('The .crx file is cut short.');
      Object.assign(signer, await crx3Signer(bytes.subarray(12, start)));
    } else if (version === 2) {
      const key = view.getUint32(8, true), sig = view.getUint32(12, true);
      start = 16 + key + sig;
      if (start > bytes.length) throw new PackageError('The .crx file is cut short.');
      signer.id = await idFromKey(bytes.subarray(16, 16 + key));
    } else throw new PackageError('This .crx version is not known.');
  }
  const { files, oddities } = readZip(bytes, start);
  if (format === 'zip' && (files.has('META-INF/mozilla.rsa') || files.has('META-INF/cose.sig') || /\.xpi$/i.test(label))) format = 'xpi';
  return { label, format, signer, ...rooted(files), oddities, bytes: bytes.length };
}

/** People often zip the folder instead of its contents; accept that too. */
function rooted(files) {
  if (files.has('manifest.json')) return { files };
  const tops = [...files.keys()].filter((n) => /^[^/]+\/manifest\.json$/.test(n));
  if (tops.length !== 1) return { files };
  const prefix = tops[0].slice(0, -'manifest.json'.length);
  const inner = new Map();
  for (const [name, file] of files) if (name.startsWith(prefix)) inner.set(name.slice(prefix.length), { ...file, path: name.slice(prefix.length) });
  return { files: inner };
}

// The .crx header is a small protocol-buffer message: field 2 and 3 hold keys,
// field 10000 holds the extension id that the store signed.
function* fields(data) {
  let p = 0;
  const varint = () => {
    let value = 0, scale = 1;
    for (let i = 0; i < 8; i++) {
      if (p >= data.length) throw new PackageError('The .crx header is damaged.');
      const b = data[p++];
      value += (b & 127) * scale;
      if (b < 128) return value;
      scale *= 128;
    }
    throw new PackageError('The .crx header is damaged.');
  };
  while (p < data.length) {
    const tag = varint();
    if ((tag & 7) !== 2) throw new PackageError('The .crx header is damaged.');
    const size = varint();
    if (p + size > data.length) throw new PackageError('The .crx header is damaged.');
    yield [Math.floor(tag / 8), data.subarray(p, p + size)];
    p += size;
  }
}

async function crx3Signer(header) {
  const keys = [];
  let id = null;
  for (const [field, value] of fields(header)) {
    if (field === 2 || field === 3) {
      for (const [inner, key] of fields(value)) if (inner === 1) keys.push(await idFromKey(key));
    } else if (field === 10000) {
      for (const [inner, raw] of fields(value)) if (inner === 1 && raw.length === 16) id = letters(raw);
    }
  }
  return { id, byOwner: id ? keys.includes(id) : false };
}

const letters = (raw) => [...raw].map((b) => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join('');
export async function idFromKey(key) {
  if (!globalThis.crypto?.subtle) return null;
  return letters(new Uint8Array(await crypto.subtle.digest('SHA-256', key)).subarray(0, 16));
}
