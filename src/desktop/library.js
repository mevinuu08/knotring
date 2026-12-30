// The private store: one copy of every extension version seen, plus the reports.
// It lives in the user's own data folder and is readable only by them.
//   library.json   what is installed and what was seen
//   files/ab/...   file contents, stored once however many versions share them
//   versions/...   which files make up a version
//   reports/...    finished comparisons
import { mkdir, readFile, writeFile, rename, readdir, rm, open, stat } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';
import os from 'node:os';
import { LIMITS, PackageError } from '../engine/limits.js';
import { FORMAT } from '../engine/snapshot.js';
import { badName } from '../engine/zip.js';
import { sha } from './open.js';
import { NAME, COMMAND } from '../name.js';

const pack = promisify(gzip), unpack = promisify(gunzip);

export function dataFolder({ platform = process.platform, home = os.homedir(), env = process.env } = {}) {
  if (env.KNOTRING_HOME) return env.KNOTRING_HOME;
  if (platform === 'win32') return path.win32.join(env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local'), NAME);
  if (platform === 'darwin') return path.posix.join(home, 'Library', 'Application Support', NAME);
  return path.posix.join(env.XDG_DATA_HOME || path.posix.join(home, '.local', 'share'), COMMAND);
}

const EMPTY = () => ({ format: 1, extensions: {}, settings: { keep: 4, notify: true, owners: false, news: false }, lastCheck: null, places: [] });

export class Library {
  constructor(folder) { this.folder = folder; }
  at(...parts) { return path.join(this.folder, ...parts); }

  async ready() {
    for (const d of ['', 'files', 'versions', 'reports', 'summaries']) await mkdir(this.at(d), { recursive: true, mode: 0o700 });
    return this;
  }

  async read() {
    let text;
    try { text = await readFile(this.at('library.json'), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return EMPTY(); throw error; }
    try {
      const data = JSON.parse(text);
      if (data?.format !== 1 || typeof data.extensions !== 'object') throw new Error('unknown format');
      return { ...EMPTY(), ...data, settings: { ...EMPTY().settings, ...data.settings } };
    } catch {
      // Never throw away something we cannot read: set it aside and start again.
      await rename(this.at('library.json'), this.at(`library.damaged-${Date.now()}.json`));
      return { ...EMPTY(), recovered: true };
    }
  }

  /** Change the library while no other copy of the program is changing it. */
  async change(fn) {
    const unlock = await this.lock();
    try {
      const data = await this.read();
      const result = await fn(data);
      delete data.recovered;
      await this.write('library.json', JSON.stringify(data, null, 1));
      return result;
    } finally { await unlock(); }
  }

  async lock() {
    const file = this.at('busy.lock');
    for (let tries = 0; ; tries++) {
      try {
        const handle = await open(file, 'wx', 0o600);
        await handle.writeFile(String(process.pid));
        await handle.close();
        return () => rm(file, { force: true });
      } catch (error) {
        if (error.code !== 'EEXIST' && error.code !== 'EPERM') throw error;
        const [pid, age] = await Promise.all([readFile(file, 'utf8').catch(() => ''), stat(file).then((s) => Date.now() - s.mtimeMs, () => 0)]);
        if (age > 2000 && !alive(Number(pid))) { await rm(file, { force: true }); continue; }
        if (tries > 600) throw new PackageError(`Another copy of ${NAME} has been busy for over a minute. Close it and try again.`);
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  }

  async write(name, data) {
    const target = this.at(name), temp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    await writeFile(temp, data, { mode: 0o600 });
    for (let tries = 0; ; tries++) {
      try { await rename(temp, target); return; } catch (error) {
        // Windows refuses to replace a file while a virus scanner is looking at it.
        if (tries > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) { await rm(temp, { force: true }); throw error; }
        await new Promise((r) => setTimeout(r, 50));
      }
    }
  }

  /** Copy one version in. Returns its fingerprint. */
  async keep(pkg) {
    const files = {}, skipped = [...pkg.oddities];
    for (const [name, file] of pkg.files) {
      let bytes;
      try { bytes = await file.read(); } catch (error) { skipped.push({ kind: 'unreadable', path: name, why: error.message }); continue; }
      const hash = sha(bytes);
      files[name] = [hash, bytes.length];
      const target = path.join('files', hash.slice(0, 2), hash + '.gz');
      if (!(await stat(this.at(target)).catch(() => null))) {
        await mkdir(this.at('files', hash.slice(0, 2)), { recursive: true, mode: 0o700 });
        await this.write(target, await pack(bytes, { level: 6 }));
      }
    }
    // The signature folder changes with every download, so it is no part of the fingerprint.
    const own = Object.keys(files).filter((n) => !n.startsWith('META-INF/')).sort();
    const fingerprint = createHash('sha256').update(own.map((n) => `${n}\0${files[n][0]}`).join('\n')).digest('hex').slice(0, 24);
    await this.write(path.join('versions', fingerprint + '.json'), JSON.stringify({ format: pkg.format, label: pkg.label, signer: pkg.signer, files, skipped }));
    return fingerprint;
  }

  async openKept(fingerprint) {
    if (!/^[0-9a-f]{24}$/.test(fingerprint)) throw new PackageError('That copy does not exist.');
    let v;
    try { v = JSON.parse(await readFile(this.at('versions', fingerprint + '.json'), 'utf8')); } catch { throw new PackageError('That copy is no longer kept.'); }
    const files = new Map(Object.entries(v.files).map(([name, [hash, size]]) => [name, { path: name, size, read: async () => {
      const bytes = new Uint8Array(await unpack(await readFile(this.at('files', hash.slice(0, 2), hash + '.gz')), { maxOutputLength: LIMITS.fileBytes }));
      if (sha(bytes) !== hash) throw new PackageError('was damaged in the private copy');
      return bytes;
    } }]));
    return { label: v.label, format: v.format, signer: v.signer ?? {}, files, oddities: v.skipped ?? [] };
  }

  async summary(fingerprint, make) {
    const name = path.join('summaries', `${fingerprint}-${FORMAT}.gz`);
    try { return JSON.parse(await unpack(await readFile(this.at(name)))); } catch { /* not there yet */ }
    const made = await make();
    await this.write(name, await pack(JSON.stringify(made), { level: 4 }));
    return made;
  }

  async saveReport(id, report) { await this.write(path.join('reports', id + '.json'), JSON.stringify(report)); }
  async report(id) {
    if (!/^[0-9a-f]{16}$/.test(id)) return null;
    try { return JSON.parse(await readFile(this.at('reports', id + '.json'), 'utf8')); } catch { return null; }
  }

  /** Remove copies nobody refers to any more. */
  async tidy(data) {
    const versions = new Set(Object.values(data.extensions).flatMap((e) => e.versions.filter((v) => v.kept).map((v) => v.fingerprint)));
    const reports = new Set(Object.values(data.extensions).flatMap((e) => e.reports.map((r) => r.id)));
    const files = new Set();
    let freed = 0;
    for (const f of await readdir(this.at('versions'))) {
      if (!/^[0-9a-f]{24}\.json$/.test(f)) continue;
      if (!versions.has(f.slice(0, 24))) { await rm(this.at('versions', f)); continue; }
      try { for (const [hash] of Object.values(JSON.parse(await readFile(this.at('versions', f), 'utf8')).files)) files.add(hash); } catch { return 0; }
    }
    for (const f of await readdir(this.at('summaries'))) if (!versions.has(f.slice(0, 24)) || !f.endsWith(`-${FORMAT}.gz`)) await rm(this.at('summaries', f), { force: true });
    for (const f of await readdir(this.at('reports'))) if (!reports.has(f.slice(0, 16))) await rm(this.at('reports', f), { force: true });
    for (const dir of await readdir(this.at('files'))) for (const f of await readdir(this.at('files', dir)).catch(() => [])) if (!files.has(f.slice(0, 32))) { freed++; await rm(this.at('files', dir, f), { force: true }); }
    return freed;
  }

  async size() {
    let total = 0;
    const walk = async (dir) => { for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) { const full = path.join(dir, e.name); if (e.isDirectory()) await walk(full); else total += (await stat(full).catch(() => ({ size: 0 }))).size; } };
    await walk(this.folder);
    return total;
  }

  /** Write a kept version out as a normal folder, for people who want to go back to it. */
  async copyOut(fingerprint, folder) {
    const pkg = await this.openKept(fingerprint);
    await mkdir(folder); // fails if it already exists, so nothing is overwritten
    const root = path.resolve(folder);
    let written = 0;
    for (const [name, file] of pkg.files) {
      const target = path.resolve(root, ...name.split('/'));
      if (badName(name) || !target.startsWith(root + path.sep) || name.split('/').some((p) => /[<>:"|?*]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))) continue;
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, await file.read(), { flag: 'wx' });
      written++;
    }
    return written;
  }

  async forgetAll() { for (const d of ['files', 'versions', 'summaries', 'reports', 'library.json']) await rm(this.at(d), { recursive: true, force: true }); await this.ready(); }
}

function alive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
