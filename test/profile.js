// A pretend home folder with pretend browsers. The user's own profiles are never touched.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { browserFolders } from '../src/desktop/browsers.js';
import { Library } from '../src/desktop/library.js';
import { zip } from './pack.js';

export const ID = 'abcdefghijklmnopabcdefghijklmnop';
export const safariLabel = ({ id, version, build, type }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>${id}</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundleVersion</key><string>${build}</string>
  <key>NSExtension</key><dict><key>NSExtensionPointIdentifier</key><string>com.apple.Safari.${type}</string></dict>
</dict></plist>`;
export function pretendHome() {
  const home = mkdtempSync(path.join(tmpdir(), 'uw-home-'));
  const folders = browserFolders({ platform: process.platform === 'win32' ? 'win32' : process.platform, home, env: { KNOTRING_APPLICATIONS: path.join(home, 'Applications') } });
  if (!folders.some((f) => f.id === 'safari')) folders.push({ id: 'safari', name: 'Safari', engine: 'safari', folder: path.join(home, 'Applications') });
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
    /** An app with a Safari extension inside, as the App Store installs it. */
    safari(files, { app = 'Lens', version = '5.7', build = '1', type = 'web-extension', id = `com.example.${app}.Extension`, plist = safariLabel({ id, version, build, type }) } = {}) {
      const inside = path.join(folderOf('safari'), `${app}.app`, 'Contents');
      rmSync(inside, { recursive: true, force: true });
      write(path.join(inside, 'PlugIns', `${path.basename(app)} Extension.appex`, 'Contents'), { 'Info.plist': plist, 'MacOS/Extension': 'program', ...Object.fromEntries(Object.entries(files ?? {}).map(([n, v]) => [`Resources/${n}`, v])) });
      return inside;
    },
    remove(browser, { id = ID, profile = 'Default' } = {}) { rmSync(path.join(folderOf(browser), profile, 'Extensions', id), { recursive: true }); },
    everything: () => { const out = []; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : out.push(path.join(d, e.name)); }; walk(home); return out; },
    done: () => rmSync(home, { recursive: true, force: true }),
  };
}
