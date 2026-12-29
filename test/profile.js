// A pretend home folder with pretend browsers. The user's own profiles are never touched.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { browserFolders } from '../src/desktop/browsers.js';
import { Library } from '../src/desktop/library.js';
import { zip } from './pack.js';

export const ID = 'abcdefghijklmnopabcdefghijklmnop';
export function pretendHome() {
  const home = mkdtempSync(path.join(tmpdir(), 'uw-home-'));
  const folders = browserFolders({ platform: process.platform === 'win32' ? 'win32' : process.platform, home, env: {} });
  const folderOf = (id) => folders.find((f) => f.id === id).folder;
  const write = (dir, files) => { for (const [name, v] of Object.entries(files)) { const f = path.join(dir, name); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, typeof v === 'object' && !(v instanceof Uint8Array) ? JSON.stringify(v) : v); } };
  return {
    home, folders, folderOf,
    library: new Library(path.join(home, 'private')),
    /** Install or update, the way Chrome does: a new folder appears, the old one goes. */
    chromium(browser, files, { id = ID, profile = 'Default', keepOld = false } = {}) {
      const root = path.join(folderOf(browser), profile, 'Extensions', id);
      if (!keepOld) rmSync(root, { recursive: true, force: true });
      const dir = path.join(root, `${files['manifest.json'].version}_0`);
      write(dir, files);
      return dir;
    },
    firefox(files, { id = 'notes@sample.invalid' } = {}) {
      const root = folderOf('firefox'), dir = path.join(root, 'ab12cd34.default-release');
      mkdirSync(path.join(dir, 'extensions'), { recursive: true });
      writeFileSync(path.join(root, 'profiles.ini'), '[Install4F96]\nDefault=ab12cd34.default-release\n\n[Profile0]\nName=default-release\nIsRelative=1\nPath=ab12cd34.default-release\n');
      const file = path.join(dir, 'extensions', `${id}.xpi`);
      writeFileSync(file, zip(files));
      return file;
    },
    remove(browser, { id = ID, profile = 'Default' } = {}) { rmSync(path.join(folderOf(browser), profile, 'Extensions', id), { recursive: true }); },
    everything: () => { const out = []; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : out.push(path.join(d, e.name)); }; walk(home); return out; },
    done: () => rmSync(home, { recursive: true, force: true }),
  };
}
