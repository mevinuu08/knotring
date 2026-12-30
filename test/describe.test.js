import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, digest } from '../src/engine/index.js';
import { ATTACKS, ORDINARY } from './samples.js';
import { snap } from './help.js';

const look = async (files) => describe(await snap(files));
const manifest = (more) => ({ manifest_version: 3, name: 'One', version: '1.0', ...more });
const titles = (l, level) => l.findings.filter((f) => f.level === level).map((f) => f.title);

test('one version: every point has words and a place, and none of it is a verdict', async () => {
  for (const { old, new: fresh } of [...Object.values(ATTACKS), ...Object.values(ORDINARY)]) for (const files of [old, fresh]) {
    const l = await look(files);
    for (const f of l.findings) {
      assert.ok(f.title && f.why && f.evidence.length && f.evidence.every((e) => e.file), f.code);
      assert.doesNotMatch(`${f.title} ${f.why}`, /\b(now|malicious|dangerous|safe|malware|virus|undefined|null)\b/i, f.title);
    }
    assert.equal(new Set(l.findings.map((f) => f.title)).size, l.findings.length, 'nothing is said twice');
  }
});

test('one version: the planted abilities are named', async () => {
  const codes = async (name) => (await look(ATTACKS[Object.keys(ATTACKS).find((k) => k.startsWith(name))].new)).findings.map((f) => f.code);
  for (const [name, ...expected] of [['picture saver', 'sites.all', 'frames.invisible', 'network.contact'], ['lens tool', 'rules.strip', 'permission.webRequest', 'runs.handler-text'], ['coupon', 'network.odd'], ['new tab photos', 'settings.searchProvider', 'settings.homepageOverride', 'settings.newTab'], ['form filler', 'reads.password-fields', 'listens.typing'], ['copy helper', 'reads.crypto-wallet'], ['price helper', 'owner.update'], ['video tool', 'patches.requests'], ['chat colors', 'runs.remote-script'], ['dark pages', 'hidden.scrambled'], ['weather', 'hidden.picture']]) {
    const found = await codes(name);
    for (const code of expected) assert.ok(found.includes(code), `${name}: ${code} is missing from ${found}`);
  }
});

test('reach: every website, some websites, none', async () => {
  const every = await look({ 'manifest.json': manifest({ host_permissions: ['*://*/*'] }) });
  assert.deepEqual(every.reach, ['every-site']); assert.equal(every.findings[0].title, 'It can see and change every website');
  const some = await look({ 'manifest.json': manifest({ host_permissions: ['https://a.sample.invalid/*'] }) });
  assert.deepEqual(some.reach, []); assert.equal(some.level, 2);
  const files = await look({ 'manifest.json': manifest({ host_permissions: ['file:///*'] }) });
  assert.deepEqual(files.reach, []);
  const none = await look({ 'manifest.json': manifest() });
  assert.deepEqual([none.level, none.findings], [0, []]);
});

test('text run as code is common in libraries, so it does not stand out by itself', async () => {
  const l = await look({ 'manifest.json': manifest({ content_scripts: [{ matches: ['https://a.sample.invalid/*'], js: ['a.js'] }] }), 'a.js': 'eval(location.hash)' });
  assert.deepEqual(titles(l, 3), []); assert.ok(titles(l, 2).includes('It runs text as code')); assert.ok(!l.reach.includes('code'));
});

test('a permission nobody has described yet is still shown, and the summary stays small', async () => {
  const l = await look({ 'manifest.json': manifest({ permissions: ['somethingNew', 'constructor', 'cookies'] }) });
  assert.equal(l.findings.filter((f) => /no words for/.test(f.title)).length, 2);
  assert.deepEqual(digest(l), { v: 1, reach: ['cookies'], level: 3, titles: ['It can read and change cookies, which keep you signed in to websites'], some: 2 });
});
