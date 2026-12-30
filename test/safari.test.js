import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { check } from '../src/desktop/watch.js';
import { serve } from '../src/desktop/server.js';
import { readTexts } from '../src/desktop/plist.js';
import { ATTACKS } from './samples.js';
import { pretendHome } from './profile.js';

const lens = ATTACKS['lens tool: safety headers removed, code from a server'];
const using = (fn) => async () => { const h = pretendHome(); try { await fn(h, (o = {}) => check(h.library, { folders: h.folders, ...o })); } finally { h.done(); } };
// An Info.plist in Apple's compact form, made with Python's plistlib.
const COMPACT = 'YnBsaXN0MDDZAQIDBAUGBwgJCgsNDg8QEhMUUUJTQmlnXxASQ0ZCdW5kbGVJZGVudGlmaWVyXENGQnVuZGxlTmFtZV8QGkNGQnVuZGxlU2hvcnRWZXJzaW9uU3RyaW5nXxAaQ0ZCdW5kbGVTdXBwb3J0ZWRQbGF0Zm9ybXNfEA9DRkJ1bmRsZVZlcnNpb25RTltOU0V4dGVuc2lvbgnRBwxVaW5uZXJfEBpjb20uZXhhbXBsZS5sZW5zLkV4dGVuc2lvbmYATADrAG4AcwAgJgBTNS43oRFWTWFjT1NYUzU3MBAF0hUWFxhfEBpOU0V4dGVuc2lvblBvaW50SWRlbnRpZmllcl8QGU5TRXh0ZW5zaW9uUHJpbmNpcGFsQ2xhc3NfEB5jb20uYXBwbGUuU2FmYXJpLndlYi1leHRlbnNpb25fEB5MZW5zLlNhZmFyaVdlYkV4dGVuc2lvbkhhbmRsZXIACAAbAB0AIQA2AEMAYAB9AI8AkQCdAJ4AoQCnAMQA0QDVANcA3gDiAOQA6QEGASIBQwAAAAAAAAIBAAAAAAAAABkAAAAAAAAAAAAAAAAAAAFk';
const only = async (h) => Object.values((await h.library.read()).extensions)[0];

test('Safari: an extension inside an app is found, and its update is explained', using(async (h, look) => {
  h.safari(lens.old, { version: '5.7' });
  const one = await look();
  assert.deepEqual([one.looked, one.first.map((f) => [f.name, f.version, f.browser]), one.problems], [1, [['Lens Tool', '5.7', 'Safari']], []]);
  h.safari(lens.new, { version: '5.8' });
  const [u] = (await look()).updates, report = await h.library.report(u.id);
  assert.deepEqual([u.from, u.to, u.level], ['5.7', '5.8', 3]);
  assert.ok(report.findings.some((f) => f.code === 'rules.strip')); assert.ok(report.notes.some((n) => /Mac app/.test(n)));
  assert.doesNotMatch(JSON.stringify(report.findings.map((f) => f.why)), /Chrome/); assert.doesNotMatch(report.findings.map((f) => f.title).join(), /Chrome/);
}));

test('Safari: the version is that of the app, even if the files inside never say so', using(async (h, look) => {
  const files = (v) => ({ ...lens[v], 'manifest.json': { ...lens[v]['manifest.json'], version: '1.0' } });
  h.safari(files('old'), { version: '2024.1' }); await look();
  h.safari(files('old'), { version: '2024.2' }); // a new app around the same extension
  const quiet = await look();
  assert.deepEqual([quiet.updates, quiet.problems], [[], []]); assert.equal((await only(h)).version, '2024.2');
  h.safari(files('new'), { version: '2024.3' });
  const [u] = (await look({ deep: false })).updates, report = await h.library.report(u.id);
  assert.deepEqual([u.from, u.to], ['2024.2', '2024.3']); assert.ok(!report.findings.some((f) => f.code === 'owner.silent'));
  const server = await serve({ library: h.library, page: '', actions: {}, startup: { get: async () => false } });
  try {
    const told = await (await fetch(`${server.address}api/look/${encodeURIComponent((await only(h)).key)}`)).json();
    assert.deepEqual([told.version, told.safari], ['2024.3', true]);
    assert.equal((await (await fetch(`${server.address}api/report/${u.id}`)).json()).keptOld, true);
  } finally { await server.close(); }
}));

test('Safari: files edited while the app stays the same stand out', using(async (h, look) => {
  h.safari(lens.old); await look();
  h.safari(lens.new);
  const [u] = (await look()).updates;
  assert.ok((await h.library.report(u.id)).findings.some((f) => f.code === 'owner.silent'));
}));

test('Safari: apps in folders, two copies, older kinds, other plug-ins, removed apps', using(async (h, look) => {
  h.safari(lens.old, { app: 'Lens' });
  h.safari(lens.new, { app: 'Backup/Lens', id: 'com.example.Lens.Extension' }); // a second copy must not look like an update back and forth
  h.safari(null, { app: 'Old Blocker', type: 'content-blocker' });
  h.safari(null, { app: 'Old Button', type: 'extension' });
  h.safari(lens.old, { app: 'Photo Sharer', plist: '<plist><dict><key>NSExtension</key><dict><key>NSExtensionPointIdentifier</key><string>com.apple.share-services</string></dict></dict></plist>' });
  h.safari(lens.old, { app: 'Broken', plist: 'bplist00 nonsense' });
  mkdirSync(path.join(h.folderOf('safari'), 'Empty.app'));
  if (process.platform !== 'win32') symlinkSync(h.home, path.join(h.folderOf('safari'), 'Loop.app'));
  const r = await look();
  assert.deepEqual([r.looked, r.problems, r.first[0].version], [1, [], '5.7']);
  assert.deepEqual(r.places.find((p) => p.browser === 'safari').closed, ['Old Blocker', 'Old Button']);
  assert.deepEqual((await h.library.read()).places.find((p) => p.browser === 'safari').closed, ['Old Blocker', 'Old Button']);
  assert.deepEqual([(await look()).updates, (await look()).removed], [[], []]);
  for (const app of ['Lens.app', 'Backup']) rmSync(path.join(h.folderOf('safari'), app), { recursive: true });
  assert.deepEqual((await look()).removed, [{ name: 'Lens Tool', browser: 'Safari' }]);
}));

test('app labels: both forms are read, damaged ones do no harm', () => {
  const good = Buffer.from(COMPACT, 'base64'), t = readTexts(good);
  assert.deepEqual(['CFBundleIdentifier', 'CFBundleShortVersionString', 'CFBundleVersion', 'CFBundleName', 'NSExtensionPointIdentifier'].map((k) => t.get(k)), ['com.example.lens.Extension', '5.7', '570', 'Lëns ☀', 'com.apple.Safari.web-extension']);
  assert.equal(readTexts(Buffer.from('<dict><!-- <key>A</key><string>no</string> --><key>A</key> <string>x &amp; y</string></dict>')).get('A'), 'x & y');
  let seed = 11;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const start = Date.now();
  for (let i = 0; i < 20000; i++) { const bad = Buffer.from(good); for (let k = 0; k <= random(4); k++) bad[random(3) ? random(bad.length) : bad.length - 1 - random(32)] = random(256); readTexts(random(5) ? bad : bad.subarray(0, random(bad.length))); }
  for (const size of [0, 8, 31, 40]) readTexts(Buffer.concat([Buffer.from('bplist00'), Buffer.alloc(size, 255)]));
  assert.ok(Date.now() - start < 20_000);
});
