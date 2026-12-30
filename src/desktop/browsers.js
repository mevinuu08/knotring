// Finds browser profiles and the extensions inside them. Only the extension folders are
// read: never history, passwords, cookies or other profile files.
import { readdir, readFile, stat, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { readTexts } from './plist.js';

/** Where each browser keeps its profiles on each system. */
export function browserFolders({ platform = process.platform, home = os.homedir(), env = process.env } = {}) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const at = (...parts) => p.join(...parts);
  const out = [];
  const chromium = (id, name, ...folders) => folders.forEach((folder) => out.push({ id, name, engine: 'chromium', folder }));
  const firefox = (id, name, ...folders) => folders.forEach((folder) => out.push({ id, name, engine: 'firefox', folder }));
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || at(home, 'AppData', 'Local'), roaming = env.APPDATA || at(home, 'AppData', 'Roaming');
    chromium('chrome', 'Chrome', at(local, 'Google', 'Chrome', 'User Data'));
    chromium('chrome-beta', 'Chrome Beta', at(local, 'Google', 'Chrome Beta', 'User Data'));
    chromium('chromium', 'Chromium', at(local, 'Chromium', 'User Data'));
    chromium('edge', 'Edge', at(local, 'Microsoft', 'Edge', 'User Data'));
    chromium('brave', 'Brave', at(local, 'BraveSoftware', 'Brave-Browser', 'User Data'));
    chromium('vivaldi', 'Vivaldi', at(local, 'Vivaldi', 'User Data'));
    chromium('opera', 'Opera', at(roaming, 'Opera Software', 'Opera Stable'));
    chromium('opera-gx', 'Opera GX', at(roaming, 'Opera Software', 'Opera GX Stable'));
    firefox('firefox', 'Firefox', at(roaming, 'Mozilla', 'Firefox'));
    firefox('librewolf', 'LibreWolf', at(roaming, 'librewolf'));
    firefox('waterfox', 'Waterfox', at(roaming, 'Waterfox'));
    firefox('zen', 'Zen', at(roaming, 'zen'));
    firefox('floorp', 'Floorp', at(roaming, 'Floorp'));
  } else if (platform === 'darwin') {
    const lib = at(home, 'Library', 'Application Support');
    chromium('chrome', 'Chrome', at(lib, 'Google', 'Chrome'));
    chromium('chrome-beta', 'Chrome Beta', at(lib, 'Google', 'Chrome Beta'));
    chromium('chromium', 'Chromium', at(lib, 'Chromium'));
    chromium('edge', 'Edge', at(lib, 'Microsoft Edge'));
    chromium('brave', 'Brave', at(lib, 'BraveSoftware', 'Brave-Browser'));
    chromium('vivaldi', 'Vivaldi', at(lib, 'Vivaldi'));
    chromium('arc', 'Arc', at(lib, 'Arc', 'User Data'));
    chromium('opera', 'Opera', at(lib, 'com.operasoftware.Opera'));
    firefox('firefox', 'Firefox', at(lib, 'Firefox'));
    firefox('librewolf', 'LibreWolf', at(lib, 'librewolf'));
    firefox('waterfox', 'Waterfox', at(lib, 'Waterfox'));
    firefox('zen', 'Zen', at(lib, 'zen'));
    firefox('floorp', 'Floorp', at(lib, 'Floorp'));
    // Safari keeps no extensions itself: they arrive inside ordinary apps.
    out.push({ id: 'safari', name: 'Safari', engine: 'safari', folder: env.KNOTRING_APPLICATIONS || '/Applications', own: at(home, 'Applications') });
  } else {
    const config = env.XDG_CONFIG_HOME || at(home, '.config'), flat = at(home, '.var', 'app'), snap = at(home, 'snap');
    chromium('chrome', 'Chrome', at(config, 'google-chrome'), at(flat, 'com.google.Chrome', 'config', 'google-chrome'));
    chromium('chrome-beta', 'Chrome Beta', at(config, 'google-chrome-beta'));
    chromium('chromium', 'Chromium', at(config, 'chromium'), at(flat, 'org.chromium.Chromium', 'config', 'chromium'), at(snap, 'chromium', 'common', 'chromium'));
    chromium('edge', 'Edge', at(config, 'microsoft-edge'), at(flat, 'com.microsoft.Edge', 'config', 'microsoft-edge'));
    chromium('brave', 'Brave', at(config, 'BraveSoftware', 'Brave-Browser'), at(flat, 'com.brave.Browser', 'config', 'BraveSoftware', 'Brave-Browser'), at(snap, 'brave', 'current', '.config', 'BraveSoftware', 'Brave-Browser'));
    chromium('vivaldi', 'Vivaldi', at(config, 'vivaldi'), at(flat, 'com.vivaldi.Vivaldi', 'config', 'vivaldi'));
    chromium('opera', 'Opera', at(config, 'opera'));
    firefox('firefox', 'Firefox', at(home, '.mozilla', 'firefox'), at(config, 'mozilla', 'firefox'), at(flat, 'org.mozilla.firefox', '.mozilla', 'firefox'), at(flat, 'org.mozilla.firefox', 'config', 'mozilla', 'firefox'), at(snap, 'firefox', 'common', '.mozilla', 'firefox'));
    firefox('librewolf', 'LibreWolf', at(home, '.librewolf'), at(flat, 'io.gitlab.librewolf-community', '.librewolf'));
    firefox('waterfox', 'Waterfox', at(home, '.waterfox'));
    firefox('zen', 'Zen', at(home, '.zen'), at(flat, 'app.zen_browser.zen', '.zen'));
    firefox('floorp', 'Floorp', at(home, '.floorp'));
  }
  return out;
}

const list = async (dir) => { try { return await readdir(dir, { withFileTypes: true }); } catch { return []; } };
const exists = async (file) => { try { return await stat(file); } catch { return null; } };
const readJson = async (file, max = 60e6) => { try { const s = await stat(file); return s.size > max ? null : JSON.parse(await readFile(file, 'utf8')); } catch { return null; } };

/** Every installed extension: {engine, id, browser, browserName, profile, profileName, path, stamp} */
export async function findExtensions(folders) {
  const found = [], places = [];
  for (const browser of folders) {
    if (!(await exists(browser.folder))?.isDirectory()) continue;
    const seen = found.length;
    const { profilesOf, extensionsOf } = ENGINES[browser.engine], closed = [];
    const profiles = await profilesOf(browser);
    for (const profile of profiles) for (const ext of await extensionsOf(profile, closed)) {
      found.push({ engine: browser.engine, browser: browser.id, browserName: browser.name, profile: profile.dir, profileName: profile.name, ...ext });
    }
    if (profiles.length) places.push({ browser: browser.id, name: browser.name, folder: browser.folder, profiles: profiles.length, extensions: found.length - seen, ...(closed.length && { closed: [...new Set(closed)].sort().slice(0, 200) }) });
  }
  return { found, places };
}

async function chromiumProfiles(browser) {
  const names = (await readJson(path.join(browser.folder, 'Local State')))?.profile?.info_cache ?? {};
  const out = [];
  if ((await exists(path.join(browser.folder, 'Extensions')))?.isDirectory()) out.push({ dir: browser.folder, name: 'Default' });
  for (const entry of await list(browser.folder)) {
    if (!entry.isDirectory() || /^(System Profile|Guest Profile|Snapshots|Crashpad)$/.test(entry.name)) continue;
    const dir = path.join(browser.folder, entry.name);
    if ((await exists(path.join(dir, 'Extensions')))?.isDirectory()) out.push({ dir, name: String(names[entry.name]?.name ?? entry.name).slice(0, 80) });
  }
  return out;
}

async function chromiumExtensions(profile) {
  const out = [];
  const root = path.join(profile.dir, 'Extensions');
  await Promise.all((await list(root)).map(async (entry) => {
    if (!entry.isDirectory() || !/^[a-p]{32}$/.test(entry.name)) return;
    // Right after an update the old and the new version can sit side by side.
    const versions = (await list(path.join(root, entry.name))).filter((v) => v.isDirectory() && /^\d+(\.\d+)*_\d+$/.test(v.name)).map((v) => v.name).sort(byVersion);
    const newest = versions.at(-1);
    if (!newest) return;
    const dir = path.join(root, entry.name, newest);
    const manifest = await exists(path.join(dir, 'manifest.json'));
    if (manifest) out.push({ id: entry.name, path: dir, stamp: `${newest}:${manifest.mtimeMs}:${manifest.size}` });
  }));
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}
const byVersion = (a, b) => { const x = a.split(/[._]/).map(Number), y = b.split(/[._]/).map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };

async function firefoxProfiles(browser) {
  const out = [], seen = new Set();
  const add = async (dir, name) => { if (!seen.has(dir) && (await exists(path.join(dir, 'extensions')))?.isDirectory()) { seen.add(dir); out.push({ dir, name: String(name).slice(0, 80) }); } };
  let ini = '';
  try { ini = await readFile(path.join(browser.folder, 'profiles.ini'), 'utf8'); } catch { /* fall back to looking around */ }
  for (const block of ini.split(/^\[/m)) {
    if (!/^Profile/i.test(block)) continue;
    const get = (key) => new RegExp(`^${key}=(.*)$`, 'mi').exec(block)?.[1].trim();
    if (get('Path')) await add(get('IsRelative') === '0' ? path.normalize(get('Path')) : path.join(browser.folder, get('Path')), get('Name') ?? get('Path'));
  }
  if (!out.length) for (const base of [browser.folder, path.join(browser.folder, 'Profiles')]) for (const e of await list(base)) if (e.isDirectory()) await add(path.join(base, e.name), e.name.replace(/^[a-z0-9]{8}\./, ''));
  return out;
}

async function firefoxExtensions(profile) {
  const out = [];
  const root = path.join(profile.dir, 'extensions');
  for (const entry of await list(root)) {
    if (!entry.isFile() || !entry.name.endsWith('.xpi')) continue;
    const file = path.join(root, entry.name);
    const info = await exists(file);
    if (info) out.push({ id: entry.name.slice(0, -4), path: file, stamp: `${info.mtimeMs}:${info.size}` });
  }
  return out;
}

async function safariProfiles(browser) {
  const out = [];
  for (const dir of new Set([browser.folder, browser.own])) if (dir && (await exists(dir))?.isDirectory()) out.push({ dir, name: 'Default' });
  return out;
}

/**
 * Apps bring Safari extensions along as plug-ins. The newer kind holds the same files as an
 * extension for Chrome. The older kinds are finished programs: only the names of their apps go
 * into `closed`, so that people know these were seen but not read.
 */
async function safariExtensions(profile, closed) {
  const apps = [], out = new Map();
  for (const e of await list(profile.dir)) {
    if (!e.isDirectory()) continue;
    if (e.name.endsWith('.app')) apps.unshift(path.join(profile.dir, e.name));
    else for (const inner of await list(path.join(profile.dir, e.name))) if (inner.isDirectory() && inner.name.endsWith('.app')) apps.push(path.join(profile.dir, e.name, inner.name));
  }
  for (const app of apps) {
    const plugins = path.join(app, 'Contents', 'PlugIns');
    let readable = false, other = false;
    for (const e of await list(plugins)) {
      if (!e.isDirectory() || !e.name.endsWith('.appex')) continue;
      const label = path.join(plugins, e.name, 'Contents', 'Info.plist'), info = await exists(label);
      if (!info?.isFile() || info.size > 1e6) continue;
      const texts = readTexts(await readFile(label).catch(() => new Uint8Array())), type = texts.get('NSExtensionPointIdentifier') ?? '';
      if (/^com\.apple\.Safari\.(extension|content-blocker)$/.test(type)) other = true;
      if (type !== 'com.apple.Safari.web-extension') continue;
      const dir = path.join(plugins, e.name, 'Contents', 'Resources'), manifest = await exists(path.join(dir, 'manifest.json'));
      if (!manifest) { other = true; continue; }
      readable = true;
      const own = texts.get('CFBundleIdentifier'), id = /^[\w.-]{1,155}$/.test(own ?? '') ? own : `${path.basename(app)}/${e.name}`.slice(0, 200);
      const version = (texts.get('CFBundleShortVersionString') ?? '').slice(0, 60) || null, build = (texts.get('CFBundleVersion') ?? '').slice(0, 60);
      if (!out.has(id)) out.set(id, { id, path: dir, version, build, stamp: `${version}:${build}:${info.mtimeMs}:${manifest.mtimeMs}:${manifest.size}` });
    }
    if (other && !readable) closed.push(path.basename(app, '.app').slice(0, 80));
  }
  return [...out.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

const ENGINES = {
  chromium: { profilesOf: chromiumProfiles, extensionsOf: chromiumExtensions },
  firefox: { profilesOf: firefoxProfiles, extensionsOf: firefoxExtensions },
  safari: { profilesOf: safariProfiles, extensionsOf: safariExtensions },
};

/** A cheap summary of every file's size and time, to notice edits without reading everything. */
export async function deepStamp(target) {
  const parts = [];
  const walk = async (dir, prefix, depth) => {
    for (const e of await list(dir)) {
      if (depth > 40 || (!prefix && e.name === '_metadata')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, `${prefix}${e.name}/`, depth + 1);
      else if (e.isFile()) { const s = await lstat(full).catch(() => null); if (s) parts.push(`${prefix}${e.name}|${s.size}|${s.mtimeMs}`); }
    }
  };
  const info = await exists(target);
  if (info?.isDirectory()) await walk(target, '', 0); else if (info) parts.push(`${info.size}|${info.mtimeMs}`);
  return parts.sort().join('\n');
}
