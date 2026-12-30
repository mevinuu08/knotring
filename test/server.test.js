import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { serve } from '../src/desktop/server.js';
import { check } from '../src/desktop/watch.js';
import { ATTACKS } from './samples.js';
import { pretendHome } from './profile.js';

const lens = ATTACKS['lens tool: safety headers removed, code from a server'];
const PAGE = `<meta content="connect-src 'none'"><script id="start">{"mode":"page"}</script>`;
const ask = (address, { method = 'GET', headers = {}, body, path } = {}) => new Promise((ok, no) => {
  const u = new URL(address);
  const r = request({ host: '127.0.0.1', port: u.port, path: path ?? u.pathname, method, headers }, (res) => { let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text })); });
  r.on('error', no); r.end(body);
});

async function using(fn) {
  const h = pretendHome();
  let startup = false;
  const look = () => check(h.library, { folders: h.folders });
  const server = await serve({ library: h.library, page: PAGE, actions: { check: look }, startup: { get: async () => startup, set: async (on) => { startup = on; } }, downloads: path.join(h.home, 'Downloads') });
  try { await fn(h, server.address, look, () => startup); } finally { await server.close(); h.done(); }
}
const json = { 'content-type': 'application/json' };

test('the page, list, report, settings and "reviewed" work', () => using(async (h, at, look, startup) => {
  h.chromium('chrome', lens.old); await look(); h.chromium('chrome', lens.new);
  const page = await ask(at);
  assert.equal(page.status, 200); assert.match(page.text, /"mode":"app"/); assert.match(page.text, /connect-src 'self'/);
  assert.equal((await ask(at + 'api/check', { method: 'POST', headers: json, body: '{}' })).status, 200);
  const state = async () => JSON.parse((await ask(at + 'api/state')).text);
  const [ext] = Object.values((await state()).extensions);
  assert.equal(ext.reports.length, 1); assert.ok(ext.can.length > 0);
  const portrait = await ask(at + 'api/look/' + encodeURIComponent(ext.key)), told = JSON.parse(portrait.text);
  assert.deepEqual([portrait.status, told.schema, told.version, told.reach[0], told.versions], [200, 'knotring/look@1', '5.8', 'every-site', 3]);
  for (const bad of ['constructor', '__proto__', 'chromium%3Anobody', '..%2f..']) assert.equal((await ask(at + 'api/look/' + bad)).status, 404, bad);
  assert.equal((await ask(at + 'api/look/%zz')).status, 400);
  const id = ext.reports[0].id;
  assert.equal(JSON.parse((await ask(at + 'api/report/' + id)).text).level, 3);
  for (const end of ['Lens Tool 5.7', 'Lens Tool 5.7 (2)']) { const { folder } = JSON.parse((await ask(at + 'api/copy', { method: 'POST', headers: json, body: JSON.stringify({ id }) })).text); assert.equal(folder, path.join(h.home, 'Downloads', end)); assert.ok(existsSync(path.join(folder, 'manifest.json'))); }
  assert.equal((await ask(at + 'api/copy', { method: 'POST', headers: json, body: '{"id":"../x"}' })).status, 404);
  await ask(at + 'api/reviewed', { method: 'POST', headers: json, body: JSON.stringify({ id }) });
  assert.equal(Object.values((await state()).extensions)[0].reports[0].reviewed, true);
  await ask(at + 'api/settings', { method: 'POST', headers: json, body: '{"keep":8,"owners":true,"startup":true,"folder":"/etc"}' });
  const s = await state();
  assert.deepEqual([s.settings.keep, s.settings.owners, s.startup, s.settings.folder], [8, true, true, undefined]); assert.equal(startup(), true);
  await ask(at + 'api/settings', { method: 'POST', headers: json, body: '{"keep":99999}' });
  assert.equal((await state()).settings.keep, 8);
}));

test('asking for news of a new version is off at first, and starts when it is turned on', async () => {
  const h = pretendHome();
  let asked = 0;
  const server = await serve({ library: h.library, page: PAGE, actions: { news: async () => { asked++; } }, startup: { get: async () => false, set: async () => {} } });
  try {
    const set = (body) => ask(server.address + 'api/settings', { method: 'POST', headers: json, body: JSON.stringify(body) }), state = async () => JSON.parse((await ask(server.address + 'api/state')).text);
    assert.deepEqual([(await state()).settings.news, (await state()).newer], [false, null]);
    await set({ notify: true }); assert.equal(asked, 0);
    await set({ news: true }); assert.equal(asked, 1); assert.equal((await state()).settings.news, true);
    await h.library.change((d) => { d.news = { asked: '2027-01-01', latest: '99.0.0' }; }); assert.equal((await state()).newer, '99.0.0');
    await set({ news: false }); assert.equal(asked, 1); assert.equal((await state()).newer, null);
  } finally { await server.close(); h.done(); }
});

test('other websites and other programs cannot use it', () => using(async (h, at) => {
  const { port, pathname } = new URL(at);
  const status = async (address, o) => (await ask(address, o)).status;
  assert.equal(await status(at, { headers: { host: `evil.invalid:${port}` } }), 421);
  assert.equal(await status(at, { headers: { host: `localhost:${port}` } }), 421);
  assert.equal(await status(at + 'api/state', { headers: { origin: 'https://evil.invalid' } }), 403);
  assert.equal(await status(at + 'api/state', { headers: { origin: 'null' } }), 403);
  assert.equal(await status(at, { headers: { 'sec-fetch-site': 'cross-site' } }), 403);
  assert.equal(await status(at, { path: '/' }), 404);
  assert.equal(await status(at, { path: pathname.replace(/.\/$/, (end) => (end === '_/' ? 'a/' : '_/')) }), 404);
  assert.equal(await status(at + 'api/check', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }), 415);
  assert.equal(await status(at + 'api/settings', { method: 'POST', headers: json, body: '{"a":"' + 'x'.repeat(20_000) + '"}' }), 413);
  assert.equal(await status(at + 'api/settings', { method: 'POST', headers: json, body: '{' }), 400);
  assert.equal(await status(at + 'api/settings', { method: 'POST', headers: json, body: 'null' }), 200);
  for (const path of ['api/report/..%2f..%2flibrary', 'api/report/constructor', 'api/constructor', 'api/state/../../x', 'api/', 'x']) assert.equal(await status(at, { path: pathname + path }), 404, path);
  const { headers } = await ask(at);
  assert.equal(headers['cache-control'], 'no-store'); assert.equal(headers['x-frame-options'], 'DENY'); assert.equal(headers['access-control-allow-origin'], undefined);
}));
