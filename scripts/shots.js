// Takes pictures of every screen in light and dark, on phone and desktop sizes. The list of
// extensions comes from a pretend home folder filled with made-up extensions.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browsers.js';
import { buildPage } from './build.js';
import { serve } from '../src/desktop/server.js';
import { check } from '../src/desktop/watch.js';
import { ATTACKS, ORDINARY } from '../test/samples.js';
import { pretendHome } from '../test/profile.js';

mkdirSync('shots', { recursive: true });
const home = pretendHome();
const samples = [...Object.values(ATTACKS).slice(0, 5), ...Object.values(ORDINARY).slice(0, 4)];
const browsers = ['chrome', 'edge', 'brave'];
const put = (which, some) => samples.forEach((s, i) => some(i) && home.chromium(browsers[i % 3], s[which], { id: 'abcdefghijklmnop'[i].repeat(32) }));
const look = (day) => check(home.library, { folders: home.folders, now: new Date(Date.now() - day * 864e5) });
put('old', () => true); await look(40);
put('new', (i) => i >= 5); await look(12);
put('new', (i) => i < 3); await look(0);
const server = await serve({ library: home.library, page: await buildPage(), actions: { check: () => look(0) }, startup: { get: async () => false, set: async () => {} } });

// The first day: everything seen once, nothing updated yet.
const calm = pretendHome();
const more = [['Quick Notes', ['storage']], ['Tab Sorter', ['tabs', 'tabGroups']], ['Copy Shelf', ['clipboardRead', 'storage']], ['Page Ruler', ['activeTab']], ['Quiet Reader', ['storage', 'scripting'], ['<all_urls>']], ['Ad Broom', ['declarativeNetRequest', 'webRequest'], ['<all_urls>']], ['Coin Clock', ['alarms']]];
samples.slice(0, 5).forEach((x, i) => calm.chromium(browsers[i % 3], x.old, { id: 'abcdefghijklmnop'[i].repeat(32) }));
more.forEach(([name, permissions, host_permissions = []], i) => calm.chromium(browsers[i % 3], { 'manifest.json': { manifest_version: 3, name, version: `${i + 1}.${i * 3 % 7}.0`, permissions, host_permissions } }, { id: 'abcdefghijklmnop'[i + 6].repeat(32) }));
await check(calm.library, { folders: calm.folders });
await calm.library.change((d) => { d.settings.news = true; d.news = { asked: new Date().toISOString(), latest: '9.0.0', told: null }; });
const firstDay = await serve({ library: calm.library, page: await buildPage(), actions: {}, startup: { get: async () => false, set: async () => {} } });

const browser = await launch('chromium');
await Promise.all(['light', 'dark'].flatMap((colorScheme) => [['phone', 390, 844], ['desktop', 1360, 850]].map(async ([name, width, height]) => {
  const context = await browser.newContext({ colorScheme, viewport: { width, height }, reducedMotion: 'reduce' });
  const tab = await context.newPage();
  const errors = [];
  tab.on('pageerror', (e) => errors.push(e.message)); tab.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shoot = async (what) => { const wide = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) errors.push(`${what} is ${wide}px too wide`); await tab.screenshot({ path: `shots/${what}-${name}-${colorScheme}.png`, fullPage: true }); };
  await tab.goto(server.address);
  await tab.getByRole('heading', { name: 'All extensions' }).waitFor(); await shoot('home'); await tab.screenshot({ path: `shots/screen-${name}-${colorScheme}.png` });
  await tab.locator('.waiting a').first().click(); await tab.getByRole('button', { name: 'I have looked at this' }).waitFor();
  await tab.goto(firstDay.address); await tab.getByRole('heading', { name: 'What they can do' }).waitFor(); await tab.locator('.rows summary').first().click(); await shoot('first-day');
  await tab.evaluate(() => { document.querySelector('.reach').scrollIntoView(); scrollBy(0, 10); }); await tab.screenshot({ path: `shots/overview-${name}-${colorScheme}.png` });
  await tab.locator('.whos').getByRole('link', { name: 'Lens Tool' }).click(); await tab.getByRole('button', { name: 'Save report' }).waitFor(); await shoot('look');
  await tab.goto(pathToFileURL(path.resolve('dist/page.html')).href); await shoot('compare');
  await tab.getByRole('button', { name: 'See an example' }).click(); await tab.getByRole('heading', { level: 1, name: /worth a look/ }).waitFor(); await shoot('report');
  console.log(name, colorScheme, errors.length ? errors : 'no errors, nothing too wide');
  await context.close();
})));
await browser.close(); await server.close(); await firstDay.close(); home.done(); calm.done();
