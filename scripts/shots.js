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
  await tab.goto(pathToFileURL(path.resolve('dist/page.html')).href); await shoot('compare');
  await tab.getByRole('button', { name: 'See an example' }).click(); await tab.getByRole('heading', { level: 1, name: /worth a look/ }).waitFor(); await shoot('report');
  console.log(name, colorScheme, errors.length ? errors : 'no errors, nothing too wide');
  await context.close();
})));
await browser.close(); await server.close(); home.done();
