// Takes the pictures the website shows: the tool on a phone, the program on a computer, and the share picture.
import { writeFileSync, copyFileSync } from 'node:fs';
import { launch } from './browsers.js';
import { buildSite } from './site.js';
const root = new URL('../', import.meta.url), browser = await launch('chromium');
const webp = async (png, w, h, type = 'image/webp') => { const t = await browser.newPage(); const url = await t.evaluate(async ([b, w, h, type]) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, w, h); return c.toDataURL(type, 0.82); }, [png.toString('base64'), w, h, type]); await t.close(); return Buffer.from(url.split(',')[1], 'base64'); };
if (!process.argv.includes('--share')) {
  const t = await browser.newPage({ viewport: { width: 390, height: 750 }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'reduce' });
  await t.goto(new URL('dist/page.html#example', root).href); await t.getByRole('heading', { level: 1, name: /worth a look/ }).waitFor(); await t.waitForTimeout(400);
  writeFileSync(new URL('site/phone.webp', root), await webp(await t.screenshot(), 780, 1500));
  const { readFileSync } = await import('node:fs');
  writeFileSync(new URL('site/computer.webp', root), await webp(readFileSync(new URL('shots/screen-desktop-light.png', root)), 1360, 850));
  writeFileSync(new URL('site/overview.webp', root), await webp(readFileSync(new URL('shots/overview-desktop-light.png', root)), 1360, 850));
} else {
  await buildSite();
  const t = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await t.goto(new URL('dist/site/index.html', root).href); await t.waitForTimeout(500);
  await t.evaluate(() => { document.querySelector('.plank').remove(); }); writeFileSync(new URL('site/share.jpg', root), await webp(await t.screenshot(), 1200, 630, 'image/jpeg'));
}
await browser.close();
