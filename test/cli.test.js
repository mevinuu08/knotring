import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ATTACKS, ORDINARY } from './samples.js';
import { zip, crx } from './pack.js';
import { pretendHome } from './profile.js';

// PROGRAM can point to the stand-alone build, to run the same tests on it.
const program = process.env.PROGRAM ? [path.resolve(process.env.PROGRAM)] : [process.execPath, fileURLToPath(new URL('../bin/knotring.js', import.meta.url))];
const start = (h, args) => spawn(program[0], [...program.slice(1), ...args], { env: { ...process.env, HOME: h.home, KNOTRING_APPLICATIONS: path.join(h.home, 'Applications'), USERPROFILE: h.home, APPDATA: path.join(h.home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(h.home, 'AppData', 'Local'), XDG_CONFIG_HOME: '', KNOTRING_HOME: path.join(h.home, 'private'), NO_COLOR: '1' } });
const cli = (h, ...args) => new Promise((ok) => { const c = start(h, args); let out = '', err = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; }); c.on('close', (code) => ok({ code, out, err })); });
const using = (fn) => async () => { const h = pretendHome(); try { await fn(h); } finally { h.done(); } };
const lens = ATTACKS['lens tool: safety headers removed, code from a server'];
const save = (h, name, bytes) => { const f = path.join(h.home, name); writeFileSync(f, bytes); return f; };

test('compare: words, JSON, page file and exit codes', using(async (h) => {
  const a = save(h, 'a.crx', crx(lens.old)), b = save(h, 'b.zip', zip(lens.new)), page = path.join(h.home, 'r.html');
  const [text, json, fail, bad, one, option] = await Promise.all([cli(h, 'compare', a, b, '--all'), cli(h, 'compare', a, b, '--json', '--html', page), cli(h, 'compare', a, b, '--fail-on', 'look', '--quiet'), cli(h, 'compare', a, save(h, 'c.crx', 'nonsense'), '--json'), cli(h, 'compare', a), cli(h, '--nope')]);
  assert.equal(text.code, 0); assert.match(text.out, /WORTH A LOOK/); assert.match(text.out, /rules\.json/);
  const report = JSON.parse(json.out);
  assert.equal(report.schema, 'knotring/report@1'); assert.equal(report.level, 3);
  assert.match(readFileSync(page, 'utf8'), /"mode":"report"/);
  assert.deepEqual([fail.code, fail.out], [3, '']);
  assert.equal(bad.code, 1); assert.ok(JSON.parse(bad.out).error);
  assert.deepEqual([one.code, option.code], [2, 2]);
}));

test('an ordinary update passes --fail-on look', using(async (h) => {
  const o = Object.values(ORDINARY)[0];
  assert.equal((await cli(h, 'compare', save(h, 'a.zip', zip(o.old)), save(h, 'b.zip', zip(o.new)), '--fail-on', 'look')).code, 0);
}));

test('names cannot control the terminal or break out of a saved page', using(async (h) => {
  const nasty = '\u001b[2J\u202e</script><script>alert(1)</script>';
  const files = (version, more = {}) => zip({ 'manifest.json': { manifest_version: 3, name: nasty, version, ...more }, ...(more.permissions ? { 'a.js': 'chrome.cookies.getAll({})' } : {}) });
  const page = path.join(h.home, 'r.html');
  const r = await cli(h, 'compare', save(h, 'a.zip', files('1')), save(h, 'b.zip', files('2', { permissions: ['cookies'], author: nasty })), '--html', page, '--all');
  assert.equal(r.code, 0); assert.ok(!/[\u001b\u202e]/.test(r.out));
  assert.ok(!readFileSync(page, 'utf8').includes('<script>alert(1)'));
}));

test('check, list, show, copy, startup and forget', using(async (h) => {
  h.chromium('chrome', lens.old);
  const first = await cli(h, 'check');
  assert.match(first.out, /first time/); assert.match(first.out, /starting point/);
  h.chromium('chrome', lens.new);
  const second = JSON.parse((await cli(h, 'check', '--json')).out);
  assert.equal(second.updates.length, 1); assert.equal(second.updates[0].level, 3);
  const list = await cli(h, 'list'); assert.match(list.out, /5\.7 -> 5\.8/);
  assert.match((await cli(h, 'show', '1')).out, /WORTH A LOOK/); assert.equal((await cli(h, 'show', '7')).code, 2);
  const target = path.join(h.home, 'saved');
  assert.equal((await cli(h, 'copy', 'lens tool', '5.7', target)).code, 0); assert.ok(existsSync(path.join(target, 'manifest.json')));
  assert.equal((await cli(h, 'copy', 'lens tool', '5.7', target)).code, 1);
  await cli(h, 'startup', 'on'); assert.match((await cli(h, 'startup')).out, /is on/); await cli(h, 'startup', 'off'); assert.match((await cli(h, 'startup')).out, /is off/);
  assert.equal((await cli(h, 'forget')).code, 2); assert.ok(existsSync(path.join(h.home, 'private', 'library.json')));
  assert.equal((await cli(h, 'forget', '--yes')).code, 0); assert.ok(!existsSync(path.join(h.home, 'private', 'library.json')));
}));

test('opening the page: one program at a time, it stops cleanly, and starts again after being cut off', using(async (h) => {
  h.chromium('chrome', lens.old);
  const open = async () => {
    const c = start(h, ['--no-open']);
    let out = '';
    const closed = new Promise((ok) => c.on('close', ok));
    const address = await new Promise((ok, no) => { c.stdout.on('data', (d) => { out += d; const m = /http:\/\/127\.0\.0\.1:\d+\/\S+\//.exec(out); if (m) ok(m[0]); }); c.on('close', () => no(new Error('stopped early: ' + out))); });
    return { address, stop: (signal) => { c.kill(signal); return closed; } };
  };
  const first = await open(), { address } = first;
  try {
    const page = await (await fetch(address)).text();
    assert.match(page, /"mode":"app"/);
    await fetch(address + 'api/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(Object.keys((await (await fetch(address + 'api/state')).json()).extensions).length, 1);
    const again = await cli(h, '--no-open');
    assert.match(again.out, /already running/); assert.ok(again.out.includes(address));
  } finally { await first.stop('SIGKILL'); }
  const second = await open(); // the note left by the first one must not block it
  assert.notEqual(second.address, address);
  assert.match(await (await fetch(second.address)).text(), /"mode":"app"/);
  const code = await second.stop('SIGTERM');
  if (process.platform !== 'win32') { assert.equal(code, 0); assert.ok(!existsSync(path.join(h.home, 'private', 'running.json'))); } // Windows has no polite stop signal
}));

test('look: one file, a watched extension by name, JSON and a page', using(async (h) => {
  const file = save(h, 'a.crx', crx(lens.new)), page = path.join(h.home, 'look.html');
  const [text, json, none, missing] = await Promise.all([cli(h, 'look', file, '--all'), cli(h, 'look', file, '--json', '--html', page), cli(h, 'look'), cli(h, 'look', path.join(h.home, 'nothing.crx'))]);
  assert.equal(text.code, 0); assert.match(text.out, /WHAT STANDS OUT/); assert.match(text.out, /every website/); assert.match(text.out, /SMALL THINGS/);
  assert.equal(JSON.parse(json.out).schema, 'knotring/look@1'); assert.match(readFileSync(page, 'utf8'), /"mode":"report"/);
  assert.deepEqual([none.code, missing.code], [2, 1]);
  h.chromium('chrome', lens.old); await cli(h, 'check');
  assert.match((await cli(h, 'look', 'lens tool')).out, /Lens Tool {2}5\.7/);
}));
