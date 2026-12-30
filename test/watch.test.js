import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, statSync, existsSync, mkdirSync, readdirSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { check, keepWatching } from '../src/desktop/watch.js';
import { browserFolders } from '../src/desktop/browsers.js';
import { dataFolder } from '../src/desktop/library.js';
import { startupFile, notify, openInBrowser, setStartup, startsUp } from '../src/desktop/system.js';
import { ownersOf } from '../src/desktop/owners.js';
import { ATTACKS } from './samples.js';
import { pretendHome, ID } from './profile.js';

const lens = ATTACKS['lens tool: safety headers removed, code from a server'];
const guard = ATTACKS['work guard: cookies sent away with permissions it already had'];
const using = (fn) => async () => { const h = pretendHome(); try { await fn(h, (o = {}) => check(h.library, { folders: h.folders, askOwners: () => { throw new Error('must not go online'); }, ...o })); } finally { h.done(); } };

test('first visit is only a starting point, the update is explained', using(async (h, look) => {
  h.chromium('chrome', lens.old);
  h.firefox(guard.old);
  const one = await look();
  assert.deepEqual([one.looked, one.first.length, one.updates.length, one.problems.length], [2, 2, 0, 0]);
  assert.equal((await look()).updates.length, 0);
  h.chromium('chrome', lens.new);
  h.firefox(guard.new);
  const two = await look();
  assert.deepEqual(two.updates.map((u) => [u.name, u.from, u.to, u.level]).sort(), [['Lens Tool', '5.7', '5.8', 3], ['Work Guard', '24.10.3', '24.10.4', 3]]);
  const report = await h.library.report(two.updates.find((u) => u.name === 'Lens Tool').id);
  assert.ok(report.findings.some((f) => f.code === 'rules.strip'));
  assert.equal((await look()).updates.length, 0, 'an update is reported once');
}));

test('a quick look notices an update without reading everything', using(async (h, look) => {
  h.chromium('brave', lens.old);
  await look();
  h.chromium('brave', lens.new, { keepOld: true }); // both versions side by side for a moment
  assert.equal((await look({ deep: false })).updates.length, 1);
}));

test('the same extension in two browsers is stored once and reported once', using(async (h, look) => {
  for (const b of ['chrome', 'edge']) h.chromium(b, lens.old);
  h.chromium('chrome', lens.old, { profile: 'Profile 1' });
  await look();
  const count = h.everything().filter((f) => f.endsWith('.gz') && f.includes(`${path.sep}files${path.sep}`)).length;
  assert.equal(count, Object.keys(lens.old).length);
  for (const b of ['chrome', 'edge']) h.chromium(b, lens.new);
  assert.equal((await look()).updates.length, 1);
  const e = (await h.library.read()).extensions[`chromium:${ID}`];
  assert.equal(Object.keys(e.places).length, 3);
  assert.equal(Object.values(e.places).filter((p) => p.version === '5.7').length, 1, 'the second profile has not updated yet');
}));

test('files edited without a new version number stand out', using(async (h, look) => {
  const dir = h.chromium('chrome', lens.old);
  await look();
  writeFileSync(path.join(dir, 'bg.js'), 'fetch("https://changed.invalid/")');
  const r = await look();
  assert.equal(r.updates[0].main, 'Its files changed, but its version number did not');
  assert.equal(r.updates[0].level, 3);
}));

test('removed, hidden and damaged extensions', using(async (h, look) => {
  h.chromium('chrome', lens.old);
  h.chromium('chrome', guard.old, { id: 'p'.repeat(32) });
  h.chromium('chrome', { 'manifest.json': { manifest_version: 3, name: 'Blue', version: '1', theme: {} } }, { id: 'c'.repeat(32) });
  mkdirSync(path.join(h.folderOf('chrome'), 'Default', 'Extensions', 'Temp'), { recursive: true });
  const broken = path.join(h.folderOf('chrome'), 'Default', 'Extensions', 'd'.repeat(32), '1.0_0');
  mkdirSync(broken, { recursive: true }); writeFileSync(path.join(broken, 'manifest.json'), '{nope');
  const one = await look();
  assert.equal(one.first.length, 2, 'themes are left out');
  assert.equal(one.problems.length, 1);
  h.remove('chrome');
  assert.deepEqual((await look()).removed, [{ name: 'Lens Tool', browser: 'Chrome' }]);
  assert.equal((await look()).removed.length, 0);
  h.chromium('chrome', lens.new);
  assert.equal((await look()).updates.length, 1, 'coming back changed is compared with the last copy');
}));

test('old copies are cleared away but the current one stays', using(async (h, look) => {
  for (let i = 1; i <= 8; i++) { h.chromium('chrome', { 'manifest.json': { ...lens.old['manifest.json'], version: `1.${i}` }, 'bg.js': `const n = ${i};` }); await look(); }
  const e = Object.values((await h.library.read()).extensions)[0];
  assert.equal(e.versions.length, 8);
  assert.deepEqual(e.versions.filter((v) => v.kept).map((v) => v.version), ['1.5', '1.6', '1.7', '1.8']);
  assert.equal(readdirSync(h.library.at('versions')).length, 4);
  const out = path.join(h.home, 'copy');
  assert.equal(await h.library.copyOut(e.versions[5].fingerprint, out), 2);
  assert.equal(readFileSync(path.join(out, 'bg.js'), 'utf8'), 'const n = 6;');
  await assert.rejects(h.library.copyOut(e.versions[5].fingerprint, out), /EEXIST/, 'never overwrites');
  await assert.rejects(h.library.openKept('../../../etc/passwd'), /does not exist/);
}));

test('the private store: closed to others, survives damage and two programs at once', using(async (h, look) => {
  h.chromium('chrome', lens.old);
  await Promise.all([look(), look(), look()]);
  if (process.platform !== 'win32') { assert.equal(statSync(h.library.folder).mode & 0o77, 0); for (const f of h.everything().filter((f) => f.startsWith(h.library.folder))) assert.equal(statSync(f).mode & 0o77, 0, f); }
  assert.equal(h.everything().filter((f) => /\.tmp$|\.lock$/.test(f)).length, 0);
  writeFileSync(h.library.at('library.json'), '{"format":1,"exten');
  const r = await look();
  assert.ok(r.recovered && r.first.length === 1);
  assert.ok(readdirSync(h.library.folder).some((f) => f.startsWith('library.damaged-')));
  writeFileSync(h.library.at('busy.lock'), '999999999');
  utimesSync(h.library.at('busy.lock'), new Date(0), new Date(0));
  await look();
  assert.ok(!existsSync(h.library.at('busy.lock')), 'a lock left by a crash is cleared');
}));

test('developer look-up only happens when it is turned on', using(async (h, look) => {
  const asked = [];
  const askOwners = (names) => async (id) => { asked.push(id); return names; };
  h.firefox(lens.old);
  await look({ askOwners: askOwners('Ann') });
  assert.deepEqual(asked, []);
  await h.library.change((d) => { d.settings.owners = true; });
  h.firefox({ ...lens.old, 'manifest.json': { ...lens.old['manifest.json'], version: '5.7.1' } });
  await look({ askOwners: askOwners('Ann') });
  h.firefox({ ...lens.old, 'manifest.json': { ...lens.old['manifest.json'], version: '5.7.2' } });
  const r = await look({ askOwners: askOwners('Bright Pixel Media') });
  assert.equal(r.updates[0].main, 'The store lists a different developer');
  assert.deepEqual(asked, ['notes@sample.invalid', 'notes@sample.invalid']);
  let url;
  assert.equal(await ownersOf('a/../b@x', { fetcher: async (u) => { url = u; return { ok: true, status: 200, json: async () => ({ authors: [{ name: 'Zed' }, { name: 'Amy' }] }) }; } }), 'Amy, Zed');
  assert.match(url, /\/addon\/a%2F\.\.%2Fb%40x\/\?/);
}));

test('keeps watching until told to stop', using(async (h) => {
  h.chromium('chrome', lens.old);
  const got = [];
  const w = keepWatching(h.library, { folders: h.folders, every: 40, onResult: (r) => got.push(...r.updates) });
  await w.first;
  h.chromium('chrome', lens.new);
  for (let i = 0; i < 200 && !got.length; i++) await new Promise((r) => setTimeout(r, 20));
  await w.stop();
  assert.equal(got.length, 1);
}));

test('knows where browsers live on Windows, Mac and Linux', () => {
  const win = browserFolders({ platform: 'win32', home: 'C:\\Users\\Ann', env: { LOCALAPPDATA: 'C:\\Users\\Ann\\AppData\\Local', APPDATA: 'C:\\Users\\Ann\\AppData\\Roaming' } });
  const mac = browserFolders({ platform: 'darwin', home: '/Users/ann', env: {} });
  const linux = browserFolders({ platform: 'linux', home: '/home/ann', env: {} });
  const has = (l, id, f) => assert.ok(l.some((b) => b.id === id && b.folder === f), `${id} ${f}`);
  has(win, 'chrome', 'C:\\Users\\Ann\\AppData\\Local\\Google\\Chrome\\User Data'); has(win, 'edge', 'C:\\Users\\Ann\\AppData\\Local\\Microsoft\\Edge\\User Data');
  has(win, 'brave', 'C:\\Users\\Ann\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data'); has(win, 'firefox', 'C:\\Users\\Ann\\AppData\\Roaming\\Mozilla\\Firefox');
  has(mac, 'chrome', '/Users/ann/Library/Application Support/Google/Chrome'); has(mac, 'edge', '/Users/ann/Library/Application Support/Microsoft Edge'); has(mac, 'firefox', '/Users/ann/Library/Application Support/Firefox');
  has(mac, 'safari', '/Applications'); assert.ok(![...win, ...linux].some((b) => b.id === 'safari'));
  has(linux, 'chrome', '/home/ann/.config/google-chrome'); has(linux, 'firefox', '/home/ann/snap/firefox/common/.mozilla/firefox'); has(linux, 'brave', '/home/ann/.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser');
  assert.equal(dataFolder({ platform: 'win32', home: 'C:\\Users\\Ann', env: {} }), 'C:\\Users\\Ann\\AppData\\Local\\Knotring');
  assert.equal(dataFolder({ platform: 'linux', home: '/home/ann', env: {} }), '/home/ann/.local/share/knotring');
});

test('names from strangers cannot become commands', async () => {
  const calls = [];
  const start = async (...a) => { calls.push(a); return true; };
  const evil = '"; rm -rf ~ $(id) `id` \' & calc\n--help';
  for (const platform of ['linux', 'darwin', 'win32']) await notify(evil, evil, { platform, start });
  for (const [command, args, options] of calls) {
    assert.ok(['notify-send', 'osascript', 'powershell.exe'].includes(command));
    if (command === 'powershell.exe') assert.ok(!args.join(' ').includes('rm -rf') && options.env.UW_TITLE.includes('rm -rf'));
    if (command === 'osascript') assert.ok(!args.slice(0, 6).join(' ').includes('rm -rf'));
    if (command === 'notify-send') assert.equal(args[1], '--');
  }
  assert.equal(await openInBrowser('javascript:alert(1)', { start }), false);
  assert.equal(await openInBrowser('http://evil.invalid/', { start }), false);
  assert.equal(await openInBrowser('http://127.0.0.1:4000/x', { platform: 'linux', start }), true);
});

test('start with the computer: right file for each system, on and off', async () => {
  const h = pretendHome();
  try {
    const win = startupFile({ platform: 'win32', home: 'C:\\Users\\Ann', env: {}, program: ['C:\\Program Files\\uw.exe'] });
    assert.match(win.path, /Startup\\Knotring\.vbs$/); assert.match(win.text, /Run """C:\\Program Files\\uw\.exe"" ""watch"" ""--quiet""", 0/);
    assert.match(startupFile({ platform: 'darwin', home: '/Users/a', env: {}, program: ['/A & B/uw'] }).text, /<string>\/A &amp; B\/uw<\/string><string>watch/);
    const o = { platform: 'linux', home: h.home, env: {}, program: ['/opt/my $app/uw'] };
    assert.match(startupFile(o).text, /Exec="\/opt\/my \\\$app\/uw" "watch" "--quiet"/);
    await setStartup(true, o); assert.equal(await startsUp(o), true);
    await setStartup(false, o); assert.equal(await startsUp(o), false);
  } finally { h.done(); }
});

test('extensions seen by an older version of this program get their overview at the next look', async () => {
  const h = pretendHome();
  try {
    h.chromium('chrome', Object.values(ATTACKS)[0].old);
    await check(h.library, { folders: h.folders });
    await h.library.change((d) => { for (const e of Object.values(d.extensions)) delete e.look; });
    const r = await check(h.library, { folders: h.folders, deep: false });
    assert.deepEqual([r.updates.length, r.first.length, r.problems.length], [0, 0, 0]);
    assert.deepEqual(Object.values((await h.library.read()).extensions)[0].look.reach, ['every-site']);
  } finally { h.done(); }
});
