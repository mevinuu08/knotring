// Opening extensions from disk on a computer. Folders are read without following links.
import { readFile, readdir, lstat, stat, open } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { openPackage } from '../engine/package.js';
import { useInflate } from '../engine/zip.js';
import { useDigest } from '../engine/snapshot.js';
import { LIMITS, PackageError } from '../engine/limits.js';

useInflate(async (data, cap) => {
  try { return inflateRawSync(data, { maxOutputLength: Math.max(1, cap) }); } catch (error) {
    throw new PackageError(error.code === 'ERR_BUFFER_TOO_LARGE' ? 'unpacks to more than it says' : 'is damaged');
  }
});
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 32);
useDigest(async (bytes) => sha(bytes));

export async function openPath(target) {
  let info;
  try { info = await stat(target); } catch { throw new PackageError(`Cannot find "${target}".`); }
  if (info.isDirectory()) return openFolder(target);
  if (!info.isFile()) throw new PackageError(`"${target}" is not an extension file or folder.`);
  if (info.size > LIMITS.packageBytes) throw new PackageError('The file is too big to check safely.');
  return openPackage(new Uint8Array(await readFile(target)), path.basename(target));
}

export async function openFolder(root) {
  const files = new Map(), oddities = [];
  let total = 0;
  const walk = async (dir, prefix, depth) => {
    if (depth > LIMITS.folderDepth) { oddities.push({ kind: 'name', path: prefix, why: 'is nested too deeply' }); return; }
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(dir, entry.name), name = prefix + entry.name;
      if (!prefix && entry.name === '_metadata') continue;
      if (entry.isSymbolicLink()) { oddities.push({ kind: 'link', path: name, why: 'is a link to somewhere else and was not opened' }); continue; }
      if (entry.isDirectory()) { await walk(full, name + '/', depth + 1); continue; }
      if (!entry.isFile()) continue;
      const { size } = await lstat(full);
      if (size > LIMITS.fileBytes) { oddities.push({ kind: 'huge', path: name, why: 'is too big to check' }); continue; }
      total += size;
      if (total > LIMITS.totalBytes || files.size >= LIMITS.files) throw new PackageError('The folder holds more than is safe to check.');
      files.set(name, { path: name, size, read: () => readCapped(full) });
    }
  };
  await walk(root, '', 0);
  return { label: path.basename(root), format: 'folder', signer: {}, files, oddities, bytes: total };
}

async function readCapped(file) {
  const handle = await open(file, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > LIMITS.fileBytes) throw new PackageError('is too big to check');
    return new Uint8Array(await handle.readFile());
  } finally { await handle.close(); }
}
