// Runs the comparison away from the page, so the page never freezes.
import { openPackage, takeSnapshot, compare, compareVersions, describe } from '../engine/index.js';

export async function compareFiles(inputs, tell) {
  const snaps = [];
  for (const [i, input] of inputs.entries()) {
    if (!input.files && !input.bytes) throw Object.assign(new Error(`${input.name} is too big to check here.`), { name: 'PackageError' });
    const pkg = input.files ? fromFolder(input) : await openPackage(input.bytes, input.name);
    snaps.push(await takeSnapshot(pkg, { onProgress: (p) => tell({ progress: (i + p) / inputs.length, name: input.name }) }));
  }
  if (snaps.length === 1) return { look: describe(snaps[0]) };
  // People drop files in any order; the version numbers say which is older.
  let [a, b] = snaps, swapped = false;
  if (compareVersions(a.manifest.version, b.manifest.version) > 0) { [a, b] = [b, a]; swapped = true; }
  return { report: compare(a, b), swapped };
}

function fromFolder({ name, files }) {
  const found = files.find((f) => /(^|\/)manifest\.json$/.test(f.path) && f.path.split('/').length <= 2);
  const prefix = found ? found.path.slice(0, -'manifest.json'.length) : '';
  const map = new Map();
  for (const { path, size, bytes } of files) if (path.startsWith(prefix)) { const p = path.slice(prefix.length); map.set(p, { path: p, size, read: async () => { if (!bytes) throw new Error('is too big to check'); return bytes; } }); }
  return { label: name, format: 'folder', signer: {}, files: map, oddities: [], bytes: 0 };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try { self.postMessage({ done: await compareFiles(data, (m) => self.postMessage(m)) }); } catch (error) { self.postMessage({ error: error.name === 'PackageError' ? error.message : `Something went wrong while reading the files (${error.message}).` }); }
  };
}
