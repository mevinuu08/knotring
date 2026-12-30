// Checks the page in a real browser engine. Run by scripts/test.js; ENGINE picks which one.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../scripts/browsers.js';
import { ATTACKS, ORDINARY } from './samples.js';
import { zip, crx } from './pack.js';

const engine = process.env.ENGINE ?? 'chromium';
const page = pathToFileURL(fileURLToPath(new URL('../dist/page.html', import.meta.url))).href;
const lens = ATTACKS['lens tool: safety headers removed, code from a server'];
const folder = mkdtempSync(path.join(tmpdir(), 'uw-page-'));
const save = (name, bytes) => { const f = path.join(folder, name); writeFileSync(f, bytes); return f; };
let browser;
before(async () => { browser = await launch(engine); });
after(async () => { await browser.close(); rmSync(folder, { recursive: true }); });

const using = (options, fn) => async () => {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, ...options });
  context.setDefaultTimeout(10_000);
  const tab = await context.newPage();
  const errors = [], asked = [];
  tab.on('pageerror', (e) => errors.push(e.message)); tab.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  tab.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) asked.push(r.url()); });
  await tab.goto(page);
  try { await fn(tab, context); assert.deepEqual(errors, []); assert.deepEqual(asked, []); } finally { await context.close(); }
};
const wait = (tab, name) => tab.getByRole('heading', { level: 1, name }).waitFor();

test('two files give a report, in either order, without going online', using({}, async (tab) => {
  await tab.setInputFiles('#files', [save('new.crx', crx(lens.new)), save('old.zip', zip(lens.old))]);
  await wait(tab, /worth a look/);
  assert.match(await tab.locator('.who').innerText(), /5\.7 to 5\.8/);
  assert.match(await tab.locator('main').innerText(), /removes safety settings from websites/);
  assert.equal(await tab.evaluate(() => document.activeElement.id), 'title');
  // A knot leads to its change.
  await tab.locator('.pick').last().focus(); await tab.keyboard.press('Enter');
  assert.equal(await tab.evaluate(() => document.activeElement.tagName), 'BUTTON');
  // Back returns to the start.
  await tab.getByRole('link', { name: 'Compare two others' }).click(); await wait(tab, /really change/);
}));

test('one file at a time works, and mistakes are explained', using({}, async (tab) => {
  const o = Object.values(ORDINARY)[0];
  await tab.setInputFiles('#files', save('a.zip', zip(o.old)));
  await tab.getByRole('button', { name: 'Remove a.zip' }).waitFor();
  await tab.setInputFiles('#files', save('b.zip', 'this is not a zip'));
  await tab.waitForFunction(() => document.querySelector('.error').textContent.length > 5);
  await tab.setInputFiles('#files', save('a.zip', zip(o.old)));
  await tab.setInputFiles('#files', save('b.zip', zip(o.new)));
  await wait(tab, /Nothing/);
}));

test('hostile names stay plain text', using({}, async (tab) => {
  const nasty = '<img src=x onerror="document.title=\'owned\'"></script><script>document.title="owned"</script>';
  const files = (version, code) => zip({ 'manifest.json': { manifest_version: 3, name: nasty, version, author: version + nasty, content_scripts: [{ matches: ['<all_urls>'], js: ['b.js'] }] }, 'b.js': code });
  await tab.setInputFiles('#files', [save('a.zip', files('1', '')), save('b.zip', files('2', `eval(name + ${JSON.stringify(nasty)})`))]);
  await wait(tab, /worth a look/);
  assert.equal(await tab.locator('main img, main script').count(), 0);
  const [download] = await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Save report' }).click()]);
  const file = path.join(folder, 'saved.html'); await download.saveAs(file);
  assert.equal(readFileSync(file, 'utf8').split('<script').length, 3); // the two that belong there
  await tab.goto(pathToFileURL(file).href);
  await wait(tab, /worth a look/);
  assert.ok(!(await tab.title()).startsWith('owned')); assert.equal(await tab.locator('main img, main script').count(), 0);
}));

for (const [name, width] of [['small phone', 320], ['phone', 390], ['tablet', 768], ['wide screen', 1920]]) test(`fits a ${name}`, using({ viewport: { width, height: 800 }, colorScheme: width % 20 ? 'dark' : 'light' }, async (tab) => {
  const fits = async (where) => {
    const r = await tab.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('main button, main .button, nav a, main select')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height < 43; }).map((e) => `${e.textContent} ${e.getBoundingClientRect().height}`), tiny: [...document.querySelectorAll('main p, main li, main button')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 15).length }));
    assert.ok(r.over <= 0, `${where} is ${r.over}px too wide`); assert.deepEqual(r.small, [], where); assert.equal(r.tiny, 0, where);
  };
  await fits('start'); await tab.getByRole('button', { name: 'See an example' }).click(); await wait(tab, /worth a look/); await fits('report');
}));

test('text stands out enough in light and dark', async () => {
  for (const colorScheme of ['light', 'dark']) await using({ colorScheme, reducedMotion: 'reduce' }, async (tab) => {
    await tab.getByRole('button', { name: 'See an example' }).click(); await wait(tab, /worth a look/);
    const weak = await tab.evaluate(() => {
      const box = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = (c) => { box.clearRect(0, 0, 1, 1); box.fillStyle = c; box.fillRect(0, 0, 1, 1); return [...box.getImageData(0, 0, 1, 1).data]; };
      const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const out = [];
      for (const e of document.querySelectorAll('header *, main *')) {
        if (e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.checkVisibility()) continue;
        let back = [0, 0, 0, 0]; for (let p = e; p && back[3] < 250; p = p.parentElement) back = rgb(getComputedStyle(p).backgroundColor);
        if (back[3] < 250) back = rgb(getComputedStyle(document.body).backgroundColor);
        const [a, b] = [light(rgb(getComputedStyle(e).color)), light(back)].sort((x, y) => y - x);
        if ((a + 0.05) / (b + 0.05) < 4.5) out.push(`${e.className || e.tagName}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
      }
      return [...new Set(out)];
    });
    assert.deepEqual(weak, [], colorScheme);
  })();
});

test('the makers are named at the bottom, in a link that keeps your page open', using({}, async (tab) => {
  const link = tab.getByRole('link', { name: 'Built with Webbinger Team' });
  assert.equal(await link.getAttribute('href'), 'https://github.com/webbingerteam-design');
  assert.equal(await link.getAttribute('target'), '_blank'); assert.match(await link.getAttribute('rel'), /noreferrer/);
}));
