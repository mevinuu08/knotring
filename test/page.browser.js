// Checks the page in a real browser engine. Run by scripts/test.js; ENGINE picks which one.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../scripts/browsers.js';
import { ATTACKS, ORDINARY } from './samples.js';
import { zip, crx } from './pack.js';
import { pretendHome } from './profile.js';
import { check } from '../src/desktop/watch.js';
import { serve } from '../src/desktop/server.js';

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

test('one file alone shows what it can do, and can be saved', using({ viewport: { width: 390, height: 800 } }, async (tab) => {
  const alone = tab.getByRole('button', { name: 'See what this one can do' });
  assert.equal(await alone.isVisible(), false);
  await tab.setInputFiles('#files', save('one.crx', crx(lens.new)));
  await alone.click(); await wait(tab, 'It can see and change every website');
  assert.match(await tab.locator('.who').innerText(), /Lens Tool version 5\.8/);
  assert.doesNotMatch(await tab.locator('main').innerText(), /undefined|null|worth a look/);
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await tab.locator('.pick').first().focus(); await tab.keyboard.press('Enter');
  assert.equal(await tab.evaluate(() => document.activeElement.getAttribute('aria-expanded')), 'true');
  const [download] = await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Save report' }).click()]);
  assert.match(download.suggestedFilename(), /^Lens[ _]Tool[ _]5\.8\.html$/); // some builds of Safari's engine write _ for a space
  const file = path.join(folder, 'saved-look.html'); await download.saveAs(file);
  await tab.goto(pathToFileURL(file).href); await wait(tab, 'It can see and change every website');
}));

test('after one file, the second one still compares them', using({}, async (tab) => {
  await tab.setInputFiles('#files', save('one.crx', crx(lens.new)));
  await tab.getByRole('button', { name: 'See what this one can do' }).waitFor();
  await tab.setInputFiles('#files', save('two.zip', zip(lens.old)));
  await wait(tab, /worth a look/);
}));

test('the first day: what all extensions can do, and each one by itself', async () => {
  const h = pretendHome();
  const samples = [lens.old, ORDINARY[Object.keys(ORDINARY)[0]].old, Object.values(ATTACKS)[2].old];
  samples.forEach((files, i) => h.chromium('chrome', files, { id: 'abc'[i].repeat(32) }));
  await check(h.library, { folders: h.folders });
  let asked = 0;
  const server = await serve({ library: h.library, page: readFileSync(new URL(page), 'utf8'), actions: { check: async () => ({ problems: [] }), news: async () => { asked++; } }, startup: { get: async () => false, set: async () => {} } });
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } }); context.setDefaultTimeout(10_000);
  try {
    const tab = await context.newPage(), errors = [], outside = [];
    tab.on('pageerror', (e) => errors.push(e.message)); tab.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    tab.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(server.address)) outside.push(r.url()); });
    await tab.goto(server.address); await wait(tab, '2 of your 3 extensions can see every website you visit');
    for (const width of [320, 768, 1366]) { await tab.setViewportSize({ width, height: 800 }); assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `too wide at ${width}`); }
    await tab.locator('.rows summary').first().click();
    assert.deepEqual((await tab.locator('.rows li').first().locator('.whos a').allInnerTexts()).sort(), ['Lens Tool', 'Work Guard']);
    assert.match(await tab.locator('.rows .calm').innerText(), /1\s+needs none of this/);
    await tab.locator('.whos').getByRole('link', { name: 'Lens Tool' }).click(); await wait(tab, 'It can see and change every website');
    await tab.getByRole('link', { name: 'All extensions' }).click(); await wait(tab, /extensions can see/);
    const news = tab.getByLabel(/Tell me when a new Knotring is out/);
    assert.equal(await news.isChecked(), false); assert.equal(asked, 0);
    await news.check(); await tab.waitForTimeout(400); assert.equal(asked, 1);
    assert.deepEqual([errors, outside], [[], []]);
  } finally { await context.close(); await server.close(); h.done(); }
});

test('a click while the screens fade is not lost', using({}, async (tab) => {
  // Slows every fade down, as on a very slow device.
  await tab.evaluate(() => { const slow = () => { for (const a of document.getAnimations()) if (a.playbackRate === 1) a.playbackRate = 0.1; requestAnimationFrame(slow); }; slow(); });
  await tab.getByRole('button', { name: 'See an example' }).click();
  await wait(tab, /worth a look/);
  await tab.waitForTimeout(300);
  const { x, y, width, height } = await tab.locator('.back').boundingBox();
  await tab.mouse.click(x + width / 2, y + height / 2);
  await wait(tab, /really change/);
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
  await tab.getByRole('link', { name: 'Compare two others' }).click(); await wait(tab, /really change/);
  await tab.setInputFiles('#files', save(`fit${width}.crx`, crx(lens.new))); await fits('one file'); await tab.getByRole('button', { name: 'See what this one can do' }).click(); await wait(tab, /every website/); await fits('one extension');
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

// The website: served the way GitHub does it, one folder below the top.
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2', jpg: 'image/jpeg' };
const website = (fn) => async () => {
  const missing = [], outside = [], errors = [];
  const server = http.createServer((q, r) => {
    const name = q.url.split(/[?#]/)[0].replace('/knotring/', '').replace(/(^|\/)$/, '$1index.html');
    let body; try { body = readFileSync(new URL(`../dist/site/${name}`, import.meta.url)); } catch { missing.push(q.url); r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] }).end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const home = `http://127.0.0.1:${server.address().port}/knotring/`, contexts = [];
  const open = async (options = {}) => {
    const context = await browser.newContext(options); contexts.push(context); const tab = await context.newPage();
    tab.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(home)) outside.push(r.url()); });
    tab.on('pageerror', (e) => errors.push(e.message)); tab.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await tab.goto(home); return tab;
  };
  try { await fn(open); assert.deepEqual([missing.filter((u) => !u.includes('favicon')), outside, errors.filter((e) => !/favicon/.test(e))], [[], [], []]); } finally { for (const c of contexts) await c.close(); server.closeAllConnections(); server.close(); }
};

test('website: fits every screen, names its makers at the top, and leads to the tool', website(async (open) => {
  await Promise.all([320, 390, 768, 1366, 1920].map(async (width) => {
    const tab = await open({ viewport: { width, height: 800 } });
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `too wide at ${width}`);
    const maker = await tab.getByRole('link', { name: /Built with Webbinger Team/ }).first().boundingBox(); assert.ok(maker.y < 10);
    await tab.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.animationName === 'grow').map((x) => x.finished))); // the slice has its full size
    const [bar, slice] = await tab.evaluate(() => ['header.top', '.disc img'].map((q) => document.querySelector(q).getBoundingClientRect()).map((b) => ({ top: b.top, bottom: b.bottom, height: b.height })));
    assert.ok(slice.top + slice.height * 0.055 >= bar.bottom, `the slice covers the menu at ${width}`);
    const main = await tab.locator('.words .button').first().boundingBox(); assert.ok(main.y + main.height <= 800, `the main button is below the first screen at ${width}`);
  }));
  const tab = await open({ viewport: { width: 1366, height: 768 } });
  for (const id of await tab.locator('a[href^="#"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')))) assert.equal(await tab.locator(id).count(), 1, id);
  await tab.getByRole('link', { name: 'Open this example' }).click();
  await wait(tab, /4 changes worth a look/);
  await tab.locator('header.top .brand').click(); await tab.getByRole('heading', { name: 'Take it home' }).waitFor();
}));

test('website: nothing moves and everything shows for people who want less motion', website(async (open) => {
  const tab = await open({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  assert.equal(await tab.evaluate(() => document.getAnimations().length), 0);
  assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('main h2, main h3, main p, main li')].filter((e) => getComputedStyle(e).opacity !== '1' && !e.matches('.fine')).length), 0);
}));
