import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { openPath } from '../src/desktop/open.js';
import { openPackage, takeSnapshot, PackageError } from '../src/engine/index.js';
import { LIMITS } from '../src/engine/limits.js';
import { analyseScript } from '../src/engine/script.js';
import { readMarkup } from '../src/engine/markup.js';
import { zip, crx } from './pack.js';
import { snap, report, codes } from './help.js';

const M = { manifest_version: 3, name: 'X', version: '1' };
const quick = (name, fn, ms = 20_000) => test(name, { timeout: ms }, fn);

quick('names that try to escape the folder are refused and reported', async () => {
  const s = await snap(zip([['manifest.json', M], ['../../evil.js', 'a'], ['/etc/passwd', 'a'], ['C:/x.js', 'a'], ['a\\..\\b.js', 'a'], ['a\u0000.js', 'a'], ['ok.js', '1']]));
  assert.deepEqual(Object.keys(s.files).sort(), ['manifest.json', 'ok.js']);
  assert.equal(s.problems.length, 5);
});

quick('two files with one name, or two names for one file, are reported', async () => {
  const twice = await snap(zip([['manifest.json', M], ['a.js', '1'], ['a.js', 'eval(x)']]));
  assert.equal(twice.problems[0].kind, 'duplicate');
  const names = await snap(zip([['manifest.json', M], ['a.js', '1']], { tweak: { 'a.js': { localName: 'b.js' } } }));
  assert.match(names.problems[0].why, /two different names/);
  const r = await report({ 'manifest.json': M }, zip([['manifest.json', { ...M, version: '2' }], ['a.js', '1'], ['a.js', '2']]));
  assert.ok(codes(r, 3).includes('hidden.package'));
});

quick('a zip bomb stops at its stated size, and huge claims are skipped', async () => {
  const zeros = Buffer.alloc(60 * 1024 * 1024);
  const lying = zip([['manifest.json', M], ['bomb.js', zeros]], { tweak: { 'bomb.js': { size: 1000 } } });
  assert.ok(lying.length < 200_000);
  const before = process.memoryUsage().rss;
  const s = await snap(lying);
  assert.match(s.problems[0].why, /more than it says/);
  assert.ok(process.memoryUsage().rss - before < 60e6, 'it must not unpack the whole bomb');
  const big = await snap(zip([['manifest.json', M], ['big.js', 'x']], { tweak: { 'big.js': { size: LIMITS.fileBytes + 1 } } }));
  assert.equal(big.problems[0].kind, 'huge');
  const many = Array.from({ length: 12 }, (_, i) => [`f${i}.bin`, 'x']);
  const tweak = Object.fromEntries(many.map(([n]) => [n, { size: LIMITS.fileBytes }]));
  await assert.rejects(snap(zip([['manifest.json', M], ...many], { tweak })), PackageError);
});

quick('damaged, cut-short and locked files give a clear message', async () => {
  const good = zip({ 'manifest.json': M, 'a.js': 'let a = 1;'.repeat(50) });
  for (const cut of [0, 1, 4, 20, good.length >> 1, good.length - 1]) await assert.rejects(openPackage(good.slice(0, cut)), PackageError);
  await assert.rejects(snap(zip({ 'readme.txt': 'hi' })), /not a browser extension/);
  await assert.rejects(snap(zip({ 'manifest.json': '{oops' })), /damaged/);
  await assert.rejects(openPackage(Buffer.from('Cr24\x03\0\0\0\xff\xff\xff\x7f', 'latin1')), PackageError);
  const locked = await snap(zip([['manifest.json', M], ['a.js', '1']], { tweak: { 'a.js': { flags: 1 } } }));
  assert.match(locked.problems[0].why, /password/);
  const odd = await snap(zip([['manifest.json', M], ['a.js', '1']], { tweak: { 'a.js': { method: 99 } } }));
  assert.match(odd.problems[0].why, /browsers do not use/);
});

quick('random damage never crashes the reader', async () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const good = crx({ 'manifest.json': M, 'a.js': 'fetch("https://a.invalid/")', 'b.html': '<script>eval(x)</script>', 'c.png': 'zz' });
  let opened = 0;
  for (let i = 0; i < 1500; i++) {
    const bad = good.slice();
    for (let n = 1 + random() * 6; n > 0; n--) bad[Math.floor(random() * bad.length)] = Math.floor(random() * 256);
    try { await takeSnapshot(await openPackage(bad)); opened++; } catch (error) { assert.equal(error.name, 'PackageError', error.stack); }
  }
  assert.ok(opened > 50 && opened < 1500);
});

quick('strange manifests do not crash', async () => {
  for (const odd of [[], 7, 'x', null, { permissions: 'tabs', content_scripts: { a: 1 }, background: [], name: {}, version: [] }, { permissions: [null, 1, {}], host_permissions: [[]], content_scripts: [null, 5, { matches: 'x', js: [1] }], declarative_net_request: { rule_resources: [null, { path: 5 }] }, content_security_policy: 9 }, { __proto__: null, constructor: 1, name: '__MSG_constructor__', default_locale: '../../x' }]) {
    const s = await snap({ 'manifest.json': JSON.stringify(odd) });
    assert.equal(typeof s.manifest.name, 'string');
  }
  assert.equal({}.polluted, undefined);
  const s = await snap(zip([['manifest.json', '{"name":"__MSG___proto____","version":"1","default_locale":"en"}'], ['_locales/en/messages.json', '{"__proto__":{"message":"x"}}'], ['__proto__', 'x'], ['constructor.js', 'eval(a)']]));
  assert.ok(s.manifest.version);
});

quick('deeply nested or enormous scripts are skimmed instead of crashing', async () => {
  for (const evil of ['['.repeat(200_000), '('.repeat(100_000) + ')'.repeat(100_000), 'a' + '.b()'.repeat(100_000), `x=${'"a"+'.repeat(60_000)}"b"`, 'if(a){}else '.repeat(20_000) + '{}', `${'a?b:'.repeat(30_000)}c`, '`${'.repeat(5000)]) {
    const r = analyseScript(`${evil}\n;eval(document.cookie)`);
    assert.ok(['full', 'text'].includes(r.read));
    if (r.read === 'text') assert.ok(r.why && r.facts.some((f) => f.d === 'eval'), 'a skim still finds eval');
  }
});

quick('text patterns cannot be slowed down by crafted input', () => {
  const start = performance.now();
  for (const evil of ['https://' + 'a.'.repeat(200_000), '<'.repeat(300_000), '<a ' + 'b='.repeat(200_000), '<!--'.repeat(100_000), '<script>'.repeat(100_000), '<script></script>'.repeat(50_000), 'http://' + 'a'.repeat(300_000), `"${'\\x41'.repeat(100_000)}"`, 'type=' + ' '.repeat(200_000) + 'password']) {
    analyseScript(`var s=${JSON.stringify(evil)};`);
    readMarkup(evil);
  }
  assert.ok(performance.now() - start < 8000, `took ${performance.now() - start} ms`);
});

quick('extension code is never run', async () => {
  globalThis.wasRun = false;
  const evil = 'globalThis.wasRun = true; process.exit(3);';
  await snap({ 'manifest.json': { ...M, background: { service_worker: 'a.js' } }, 'a.js': evil, 'b.html': `<script>${evil}</script><img src=x onerror="${evil}">`, '_locales/en/messages.json': evil });
  assert.equal(globalThis.wasRun, false);
});

quick('folders: links are not followed', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'uw-'));
  try {
    mkdirSync(path.join(dir, 'ext/sub'), { recursive: true });
    writeFileSync(path.join(dir, 'secret.txt'), 'secret');
    writeFileSync(path.join(dir, 'ext/manifest.json'), JSON.stringify(M));
    symlinkSync(path.join(dir, 'secret.txt'), path.join(dir, 'ext/link.js'));
    symlinkSync(dir, path.join(dir, 'ext/sub/loop'));
    const pkg = await openPath(path.join(dir, 'ext'));
    assert.deepEqual([...pkg.files.keys()], ['manifest.json']);
    assert.equal(pkg.oddities.length, 2);
    await assert.rejects(openPath(path.join(dir, 'nope')), /Cannot find/);
  } finally { rmSync(dir, { recursive: true }); }
});

quick('hidden characters in names and code are made visible', async () => {
  const s = await snap({ 'manifest.json': M, 'a.js': 'fetch("https://a.invalid/\u202egnp.exe\u200b")' });
  assert.ok(!/[\u202e\u200b]/.test(JSON.stringify(s.scripts['a.js'].facts.map((f) => f.x))));
});

quick('the browser unpacker has the same limits as the desktop one', async () => {
  // The page uses DecompressionStream; run the same bomb through it in a clean process.
  const { spawnSync } = await import('node:child_process');
  const code = `import {readZip} from ${JSON.stringify(new URL('../src/engine/zip.js', import.meta.url).href)};
    import {zip} from ${JSON.stringify(new URL('./pack.js', import.meta.url).href)};
    const z = readZip(zip([['bomb', Buffer.alloc(4e7)], ['ok', 'fine']], { tweak: { bomb: { size: 1000 } } }));
    let why; try { await z.files.get('bomb').read(); } catch (e) { why = e.message; }
    console.log(why, new TextDecoder().decode(await z.files.get('ok').read()));`;
  const out = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.match(out.stdout, /more than it says fine/, out.stderr);
  assert.ok(deflateRawSync);
});
